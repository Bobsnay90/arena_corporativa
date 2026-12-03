-- Arena V0.6.3 — migração incremental sobre V0.6.1.
-- Faça backup, feche as abas antigas, execute no projeto dedicado.
-- Mantém jogadores, times, sorteio, grupos, partidas e permissões.
-- Depois de aplicar, somente o cliente V0.6.3 (ou posterior compatível) grava.
BEGIN;

-- 1. Projeção pública: inclui somente os campos públicos necessários.
CREATE OR REPLACE FUNCTION public.arena_project(d jsonb)
RETURNS jsonb
LANGUAGE sql
IMMUTABLE
SET search_path = ''
AS $function$
SELECT jsonb_build_object(
    'name', d->'name',

    'players',
    COALESCE(
        (
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', p->'id',
                    'name', p->'name',
                    'photo', p->'photo',
                    'rating', 0
                )
                ORDER BY ord
            )
            FROM jsonb_array_elements(
                CASE
                    WHEN jsonb_typeof(d->'players') = 'array'
                    THEN d->'players'
                    ELSE '[]'::jsonb
                END
            ) WITH ORDINALITY AS x(p, ord)
        ),
        '[]'::jsonb
    ),

    'teams',
    COALESCE(
        (
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', t->'id',
                    'name', t->'name',
                    'crest', t->'crest'
                )
                ORDER BY ord
            )
            FROM jsonb_array_elements(
                CASE
                    WHEN jsonb_typeof(d->'teams') = 'array'
                    THEN d->'teams'
                    ELSE '[]'::jsonb
                END
            ) WITH ORDINALITY AS x(t, ord)
        ),
        '[]'::jsonb
    ),

    'evaluatedCount',
    (
        SELECT COUNT(*)
        FROM jsonb_array_elements(
            CASE
                WHEN jsonb_typeof(d->'players') = 'array'
                THEN d->'players'
                ELSE '[]'::jsonb
            END
        ) AS x(p)
        WHERE jsonb_typeof(p->'rating') = 'number'
          AND (p->>'rating')::numeric BETWEEN 1 AND 5
    ),

    'draw',
    CASE
        WHEN d->'draw' IS NULL OR d->'draw' = 'null'::jsonb
        THEN 'null'::jsonb
        ELSE jsonb_build_object(
            'index',
            CASE
                WHEN COALESCE(d->'draw'->>'index', '') ~ '^[0-9]+$'
                THEN (d->'draw'->>'index')::integer
                ELSE 0
            END,
            'queue',
            COALESCE(
                (
                    SELECT jsonb_agg(
                        jsonb_build_object(
                            'player', q->'player',
                            'team', q->'team'
                        )
                        ORDER BY ord
                    )
                    FROM jsonb_array_elements(
                        CASE
                            WHEN jsonb_typeof(d->'draw'->'queue') = 'array'
                            THEN d->'draw'->'queue'
                            ELSE '[]'::jsonb
                        END
                    ) WITH ORDINALITY AS x(q, ord)
                    WHERE ord <= CASE
                        WHEN COALESCE(d->'draw'->>'index', '') ~ '^[0-9]+$'
                        THEN (d->'draw'->>'index')::integer
                        ELSE 0
                    END
                ),
                '[]'::jsonb
            )
        )
    END,

    'lifecycle', jsonb_build_object(
        'status', COALESCE(d->'lifecycle'->'status', '"preparation"'::jsonb),
        'startedAt', d->'lifecycle'->'startedAt',
        'endedAt', d->'lifecycle'->'endedAt'
    ),

    'settings',
    jsonb_build_object(
        'format', COALESCE(d->'settings'->'format', '"single_round_robin"'::jsonb),
        'points', COALESCE(
            d->'settings'->'points',
            '{"win":3,"draw":1,"loss":0}'::jsonb
        ),
        'tiebreakers', COALESCE(
            d->'settings'->'tiebreakers',
            '["points","wins","goal_difference","goals_for","head_to_head","draw"]'::jsonb
        )
    ),

    'groups',
    COALESCE(
        (
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', g->'id',
                    'name', g->'name',
                    'teamIds', COALESCE(g->'teamIds', '[]'::jsonb)
                )
                ORDER BY ord
            )
            FROM jsonb_array_elements(
                CASE
                    WHEN jsonb_typeof(d->'groups') = 'array'
                    THEN d->'groups'
                    ELSE '[]'::jsonb
                END
            ) WITH ORDINALITY AS x(g, ord)
        ),
        '[]'::jsonb
    ),

    'matches',
    COALESCE(
        (
            SELECT jsonb_agg(
                jsonb_build_object(
                    'id', m->'id',
                    'stage', m->'stage',
                    'groupId', m->'groupId',
                    'round', m->'round',
                    'homeTeamId', m->'homeTeamId',
                    'awayTeamId', m->'awayTeamId',
                    'scheduledAt', m->'scheduledAt',
                    'status', m->'status',
                    'homeScore', m->'homeScore',
                    'awayScore', m->'awayScore',
                    'homePenalties', m->'homePenalties',
                    'awayPenalties', m->'awayPenalties',
                    'winnerTeamId', m->'winnerTeamId'
                )
                ORDER BY ord
            )
            FROM jsonb_array_elements(
                CASE
                    WHEN jsonb_typeof(d->'matches') = 'array'
                    THEN d->'matches'
                    ELSE '[]'::jsonb
                END
            ) WITH ORDINALITY AS x(m, ord)
        ),
        '[]'::jsonb
    ),

    'knockout',
    jsonb_build_object(
        'rounds', COALESCE(d->'knockout'->'rounds', '[]'::jsonb),
        'championTeamId', d->'knockout'->'championTeamId'
    )
);
$function$;

-- 2. Gravação administrativa com compatibilidade retroativa.
-- Campos novos ausentes no payload são preservados do documento atual.
CREATE OR REPLACE FUNCTION public.arena_commit(
    expected_revision bigint,
    payload jsonb
)
RETURNS bigint
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$
DECLARE
    new_revision bigint;
    d jsonb;
    current_doc jsonb;
    old_status text;
    new_status text;
    structural_change boolean;
    reset_ok boolean;
    player_count integer;
    team_count integer;
    min_count integer;
    max_count integer;
BEGIN
    IF NOT public.arena_is_admin() THEN
        RAISE EXCEPTION 'Acesso negado'
            USING ERRCODE = '42501';
    END IF;

    IF jsonb_typeof(payload) IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Payload inválido';
    END IF;

    IF jsonb_typeof(payload->'players') IS DISTINCT FROM 'array'
       OR jsonb_typeof(payload->'teams') IS DISTINCT FROM 'array'
       OR jsonb_typeof(payload->'name') IS DISTINCT FROM 'string' THEN
        RAISE EXCEPTION 'Documento inválido';
    END IF;

    SELECT a.document
      INTO current_doc
      FROM public.arena_private AS a
     WHERE a.id = 1
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Documento privado da Arena não encontrado';
    END IF;

    old_status := COALESCE(current_doc->'lifecycle'->>'status','preparation');
    IF old_status = 'ended' THEN
        RAISE EXCEPTION 'Campeonato encerrado: dados oficiais bloqueados' USING ERRCODE='42501';
    END IF;
    IF jsonb_typeof(payload->'lifecycle') IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Atualize a Arena para V0.6.3 antes de gravar';
    END IF;
    new_status := payload->'lifecycle'->>'status';
    IF new_status IS NULL OR new_status NOT IN ('preparation','active','ended') THEN
        RAISE EXCEPTION 'Estado do campeonato inválido';
    END IF;
    d := jsonb_build_object(
        'lifecycle', jsonb_build_object(
            'status', new_status,
            'startedAt', payload->'lifecycle'->'startedAt',
            'endedAt', payload->'lifecycle'->'endedAt'
        ),
        'name', payload->'name',
        'players', payload->'players',
        'teams', payload->'teams',

        'draw',
        CASE
            WHEN payload ? 'draw' THEN payload->'draw'
            ELSE COALESCE(current_doc->'draw', 'null'::jsonb)
        END,

        'settings',
        CASE
            WHEN payload ? 'settings' THEN payload->'settings'
            ELSE COALESCE(
                current_doc->'settings',
                '{
                    "format":"single_round_robin",
                    "points":{"win":3,"draw":1,"loss":0},
                    "tiebreakers":[
                        "points",
                        "wins",
                        "goal_difference",
                        "goals_for",
                        "head_to_head",
                        "draw"
                    ]
                }'::jsonb
            )
        END,

        'groups',
        CASE
            WHEN payload ? 'groups' THEN payload->'groups'
            ELSE COALESCE(current_doc->'groups', '[]'::jsonb)
        END,

        'matches',
        CASE
            WHEN payload ? 'matches' THEN payload->'matches'
            ELSE COALESCE(current_doc->'matches', '[]'::jsonb)
        END,

        'knockout',
        CASE
            WHEN payload ? 'knockout' THEN payload->'knockout'
            ELSE COALESCE(
                current_doc->'knockout',
                '{"rounds":[],"championTeamId":null}'::jsonb
            )
        END
    );

    IF jsonb_array_length(d->'teams') NOT BETWEEN 2 AND 16
       OR jsonb_array_length(d->'players') > 1000
       OR length(d->>'name') NOT BETWEEN 1 AND 100
       OR octet_length(d::text) > 2000000 THEN
        RAISE EXCEPTION 'Limites excedidos';
    END IF;

    IF jsonb_typeof(d->'settings') IS DISTINCT FROM 'object'
       OR jsonb_typeof(d->'settings'->'points') IS DISTINCT FROM 'object'
       OR jsonb_typeof(d->'settings'->'tiebreakers') IS DISTINCT FROM 'array'
       OR jsonb_typeof(d->'groups') IS DISTINCT FROM 'array'
       OR jsonb_typeof(d->'matches') IS DISTINCT FROM 'array'
       OR jsonb_typeof(d->'knockout') IS DISTINCT FROM 'object'
       OR jsonb_typeof(d->'knockout'->'rounds') IS DISTINCT FROM 'array' THEN
        RAISE EXCEPTION 'Estrutura de campeonato inválida';
    END IF;

    IF jsonb_array_length(d->'groups') > 4
       OR jsonb_array_length(d->'matches') > 1000 THEN
        RAISE EXCEPTION 'Limites de grupos ou partidas excedidos';
    END IF;

    IF d->'draw' IS DISTINCT FROM 'null'::jsonb
       AND (
           jsonb_typeof(d->'draw') IS DISTINCT FROM 'object'
           OR jsonb_typeof(d->'draw'->'queue') IS DISTINCT FROM 'array'
       ) THEN
        RAISE EXCEPTION 'Estrutura de sorteio inválida';
    END IF;

    IF EXISTS (
        SELECT 1
          FROM jsonb_array_elements(d->'groups') AS x(g)
         WHERE jsonb_typeof(g) IS DISTINCT FROM 'object'
            OR jsonb_typeof(g->'id') IS DISTINCT FROM 'string'
            OR jsonb_typeof(g->'name') IS DISTINCT FROM 'string'
            OR jsonb_typeof(g->'teamIds') IS DISTINCT FROM 'array'
    ) THEN
        RAISE EXCEPTION 'Estrutura de grupo inválida';
    END IF;

    IF EXISTS (
        SELECT 1
          FROM jsonb_array_elements(d->'matches') AS x(m)
         WHERE jsonb_typeof(m) IS DISTINCT FROM 'object'
            OR jsonb_typeof(m->'id') IS DISTINCT FROM 'string'
            OR jsonb_typeof(m->'stage') IS DISTINCT FROM 'string'
            OR jsonb_typeof(m->'homeTeamId') IS DISTINCT FROM 'string'
            OR jsonb_typeof(m->'awayTeamId') IS DISTINCT FROM 'string'
    ) THEN
        RAISE EXCEPTION 'Estrutura de partida inválida';
    END IF;

    -- Mantém IDs e avaliações consistentes; nomes e fotos não invalidam a convocação.
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(d->'players') p
      WHERE jsonb_typeof(p->'id') IS DISTINCT FROM 'string'
         OR jsonb_typeof(p->'name') IS DISTINCT FROM 'string'
         OR length(btrim(p->>'name')) NOT BETWEEN 1 AND 100
         OR jsonb_typeof(p->'rating') IS DISTINCT FROM 'number'
         OR (p->>'rating')::numeric NOT IN (0,1,2,3,4,5)) THEN
        RAISE EXCEPTION 'Atleta inválido';
    END IF;
    IF EXISTS (SELECT 1 FROM jsonb_array_elements(d->'teams') t
      WHERE jsonb_typeof(t->'id') IS DISTINCT FROM 'string'
         OR jsonb_typeof(t->'name') IS DISTINCT FROM 'string'
         OR length(btrim(t->>'name')) NOT BETWEEN 1 AND 100) THEN
        RAISE EXCEPTION 'Equipe inválida';
    END IF;
    player_count := jsonb_array_length(d->'players');
    team_count := jsonb_array_length(d->'teams');
    IF (SELECT count(DISTINCT p->>'id') FROM jsonb_array_elements(d->'players') p) <> player_count
       OR (SELECT count(DISTINCT lower(btrim(p->>'name'))) FROM jsonb_array_elements(d->'players') p) <> player_count
       OR (SELECT count(DISTINCT t->>'id') FROM jsonb_array_elements(d->'teams') t) <> team_count
       OR (SELECT count(DISTINCT lower(btrim(t->>'name'))) FROM jsonb_array_elements(d->'teams') t) <> team_count THEN
        RAISE EXCEPTION 'IDs ou nomes duplicados';
    END IF;

    -- Encerra sem modificar qualquer dado esportivo, nem mesmo o sorteio parcial.
    IF new_status = 'ended' THEN
        IF (d-'lifecycle') IS DISTINCT FROM (current_doc-'lifecycle') THEN
            RAISE EXCEPTION 'Encerramento não pode modificar o resultado atual';
        END IF;
        IF d->'lifecycle'->'startedAt' IS DISTINCT FROM COALESCE(current_doc->'lifecycle'->'startedAt','null'::jsonb)
           OR jsonb_typeof(d->'lifecycle'->'endedAt') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION 'Data de encerramento inválida';
        END IF;
        PERFORM (d->'lifecycle'->>'endedAt')::timestamptz;
    ELSE
        IF d->'lifecycle'->'endedAt' IS DISTINCT FROM 'null'::jsonb THEN
            RAISE EXCEPTION 'Data de encerramento indevida';
        END IF;
        IF new_status = 'preparation' AND d->'lifecycle'->'startedAt' IS DISTINCT FROM 'null'::jsonb THEN
            RAISE EXCEPTION 'Data de início indevida';
        END IF;
        IF new_status = 'active' THEN
            IF jsonb_typeof(d->'lifecycle'->'startedAt') IS DISTINCT FROM 'string' THEN
                RAISE EXCEPTION 'Data de início inválida';
            END IF;
            PERFORM (d->'lifecycle'->>'startedAt')::timestamptz;
            IF old_status='active' AND d->'lifecycle'->'startedAt' IS DISTINCT FROM current_doc->'lifecycle'->'startedAt' THEN
                RAISE EXCEPTION 'Data de início não pode ser alterada';
            END IF;
        END IF;
        structural_change := (
            (SELECT COALESCE(jsonb_agg(jsonb_build_array(p->'id',p->'rating') ORDER BY p->>'id'),'[]'::jsonb) FROM jsonb_array_elements(d->'players') p)
            IS DISTINCT FROM
            (SELECT COALESCE(jsonb_agg(jsonb_build_array(p->'id',p->'rating') ORDER BY p->>'id'),'[]'::jsonb) FROM jsonb_array_elements(current_doc->'players') p)
            OR (SELECT jsonb_agg(t->'id' ORDER BY t->>'id') FROM jsonb_array_elements(d->'teams') t)
            IS DISTINCT FROM (SELECT jsonb_agg(t->'id' ORDER BY t->>'id') FROM jsonb_array_elements(current_doc->'teams') t)
        );
        reset_ok := d->'draw' = 'null'::jsonb AND d->'groups' = '[]'::jsonb AND d->'matches' = '[]'::jsonb
            AND d->'knockout' = '{"rounds":[],"championTeamId":null}'::jsonb AND new_status='preparation';
        IF structural_change AND (current_doc->'draw' IS DISTINCT FROM 'null'::jsonb OR old_status='active') AND NOT reset_ok THEN
            RAISE EXCEPTION 'Mudança de elenco exige reiniciar o sorteio e a competição';
        END IF;
        IF old_status='active' AND new_status='active' AND d->'draw' IS DISTINCT FROM current_doc->'draw' THEN
            RAISE EXCEPTION 'Para alterar o sorteio, volte à preparação';
        END IF;
        IF old_status='active' AND (new_status='preparation' OR structural_change) THEN
            IF NOT reset_ok THEN RAISE EXCEPTION 'Reinício inválido'; END IF;
            IF EXISTS (SELECT 1 FROM jsonb_array_elements(current_doc->'matches') m
                WHERE m->>'homeScore' IS NOT NULL OR m->>'awayScore' IS NOT NULL OR m->>'status' IN ('finished','completed'))
                OR current_doc->'knockout'->>'championTeamId' IS NOT NULL THEN
                RAISE EXCEPTION 'Não é permitido reiniciar com resultados registrados';
            END IF;
        END IF;
        -- Toda convocação deve conter cada atleta exatamente uma vez, em equipes válidas.
        IF d->'draw' IS DISTINCT FROM 'null'::jsonb THEN
            IF jsonb_typeof(d->'draw'->'index') IS DISTINCT FROM 'number'
               OR (d->'draw'->>'index')::numeric <> trunc((d->'draw'->>'index')::numeric)
               OR (d->'draw'->>'index')::numeric NOT BETWEEN 0 AND player_count
               OR jsonb_array_length(d->'draw'->'queue') <> player_count
               OR (SELECT count(DISTINCT q->>'player') FROM jsonb_array_elements(d->'draw'->'queue') q) <> player_count
               OR EXISTS (SELECT 1 FROM jsonb_array_elements(d->'draw'->'queue') q
                   WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(d->'players') p WHERE p->>'id'=q->>'player')
                      OR NOT EXISTS (SELECT 1 FROM jsonb_array_elements(d->'teams') t WHERE t->>'id'=q->>'team')) THEN
                RAISE EXCEPTION 'Fila de sorteio inválida';
            END IF;
            SELECT min(cnt),max(cnt) INTO min_count,max_count FROM (
                SELECT (SELECT count(*) FROM jsonb_array_elements(d->'draw'->'queue') q WHERE q->>'team'=t->>'id') AS cnt
                FROM jsonb_array_elements(d->'teams') t
            ) counts;
            IF min_count < 1 OR max_count-min_count > 1 THEN RAISE EXCEPTION 'Equipes com quantidade desequilibrada'; END IF;
        END IF;
        IF new_status='active' THEN
            IF d->'draw' = 'null'::jsonb OR player_count < team_count
               OR (d->'draw'->>'index')::numeric IS DISTINCT FROM player_count::numeric
               OR EXISTS (SELECT 1 FROM jsonb_array_elements(d->'players') p WHERE (p->>'rating')::numeric NOT BETWEEN 1 AND 5) THEN
                RAISE EXCEPTION 'Conclua a avaliação técnica e o sorteio antes de iniciar';
            END IF;
        END IF;
    END IF;

    UPDATE public.arena_private
       SET document = d,
           revision = revision + 1
     WHERE id = 1
       AND revision = expected_revision
     RETURNING revision INTO new_revision;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'ARENA_CONFLICT'
            USING ERRCODE = '40001';
    END IF;

    UPDATE public.arena_public
       SET document = public.arena_project(d),
           revision = new_revision
     WHERE id = 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Documento público da Arena não encontrado';
    END IF;

    RETURN new_revision;
END;
$function$;

-- 3. Permissões explícitas: gravação somente pela função administrativa.
REVOKE ALL ON FUNCTION public.arena_commit(bigint, jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.arena_commit(bigint, jsonb) TO authenticated;

REVOKE ALL ON FUNCTION public.arena_project(jsonb) FROM PUBLIC, anon, authenticated;

REVOKE ALL ON FUNCTION public.arena_is_admin() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.arena_is_admin() TO authenticated;

-- 4. Inicializa os novos campos sem apagar os dados existentes.
DO $migration$
DECLARE
    current_doc jsonb;
    new_revision bigint;
BEGIN
    SELECT a.document
      INTO current_doc
      FROM public.arena_private AS a
     WHERE a.id = 1
     FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Documento privado da Arena não encontrado';
    END IF;

    IF NOT (current_doc ? 'settings' AND current_doc ? 'groups' AND current_doc ? 'matches' AND current_doc ? 'knockout') THEN
        RAISE EXCEPTION 'Aplique primeiro a migração V0.6.1';
    END IF;
    current_doc := current_doc || jsonb_build_object(
        'lifecycle', COALESCE(current_doc->'lifecycle','{"status":"preparation","startedAt":null,"endedAt":null}'::jsonb),
        'settings',
        COALESCE(
            current_doc->'settings',
            '{
                "format":"single_round_robin",
                "points":{"win":3,"draw":1,"loss":0},
                "tiebreakers":[
                    "points",
                    "wins",
                    "goal_difference",
                    "goals_for",
                    "head_to_head",
                    "draw"
                ]
            }'::jsonb
        ),
        'groups',
        COALESCE(current_doc->'groups', '[]'::jsonb),
        'matches',
        COALESCE(current_doc->'matches', '[]'::jsonb),
        'knockout',
        COALESCE(
            current_doc->'knockout',
            '{"rounds":[],"championTeamId":null}'::jsonb
        )
    );

    UPDATE public.arena_private
       SET document = current_doc,
           revision = revision + 1
     WHERE id = 1
     RETURNING revision INTO new_revision;

    UPDATE public.arena_public
       SET document = public.arena_project(current_doc),
           revision = new_revision
     WHERE id = 1;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Documento público da Arena não encontrado';
    END IF;
END;
$migration$;

COMMIT;

-- Conferência somente de leitura
SELECT p.revision AS revisao_privada, u.revision AS revisao_publica,
       p.document->'lifecycle' AS estado_privado,
       u.document->'lifecycle' AS estado_publico,
       jsonb_array_length(p.document->'players') AS jogadores,
       jsonb_array_length(p.document->'teams') AS times,
       p.document->'draw' IS DISTINCT FROM 'null'::jsonb AS tem_sorteio
FROM public.arena_private p JOIN public.arena_public u USING(id) WHERE p.id=1;
