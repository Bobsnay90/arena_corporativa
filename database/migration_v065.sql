-- Arena V0.6.5 — placares ao vivo, artilharia e histórico de campeonatos.
-- Faça backup e execute esta migração uma única vez após a V0.6.3.
-- Preserva cadastros, sorteio, grupos, partidas e permissões existentes.
-- O cliente V0.6.5 depende dos campos history e matches.goals.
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
                    'winnerTeamId', m->'winnerTeamId',
                    'goals', COALESCE(m->'goals', '[]'::jsonb)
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
    ),

    -- Os arquivos históricos já guardam somente IDs e nomes dos atletas,
    -- sem notas técnicas ou fotografias privadas.
    'history', COALESCE(d->'history', '[]'::jsonb)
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
    archive_snapshot jsonb;
    expected_history jsonb;
    previous_history_count integer;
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
    IF jsonb_typeof(payload->'lifecycle') IS DISTINCT FROM 'object' THEN
        RAISE EXCEPTION 'Atualize a Arena para V0.6.5 antes de gravar';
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
        END,

        'history',
        CASE
            WHEN payload ? 'history' THEN payload->'history'
            ELSE COALESCE(current_doc->'history', '[]'::jsonb)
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

    IF EXISTS (
        SELECT 1
          FROM jsonb_array_elements(d->'matches') AS x(m)
         WHERE (m ? 'goals' AND jsonb_typeof(m->'goals') IS DISTINCT FROM 'array')
            OR (m ? 'status' AND (jsonb_typeof(m->'status') IS DISTINCT FROM 'string'
                                  OR m->>'status' NOT IN ('scheduled','live','finished')))
            OR (m->'homeScore' IS NOT NULL AND m->'homeScore' <> 'null'::jsonb
                AND (jsonb_typeof(m->'homeScore') IS DISTINCT FROM 'number'
                     OR (m->>'homeScore')::numeric NOT BETWEEN 0 AND 99
                     OR trunc((m->>'homeScore')::numeric) <> (m->>'homeScore')::numeric))
            OR (m->'awayScore' IS NOT NULL AND m->'awayScore' <> 'null'::jsonb
                AND (jsonb_typeof(m->'awayScore') IS DISTINCT FROM 'number'
                     OR (m->>'awayScore')::numeric NOT BETWEEN 0 AND 99
                     OR trunc((m->>'awayScore')::numeric) <> (m->>'awayScore')::numeric))
    ) THEN
        RAISE EXCEPTION 'Placar ou eventos da partida inválidos';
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

    -- O encerramento arquiva uma cópia do campeonato sem alterar seus resultados.
    IF new_status = 'ended' THEN
        IF old_status <> 'active' THEN
            RAISE EXCEPTION 'Somente um campeonato em andamento pode ser encerrado';
        END IF;
        IF (d-'lifecycle'-'history') IS DISTINCT FROM (current_doc-'lifecycle'-'history') THEN
            RAISE EXCEPTION 'Encerramento não pode modificar os resultados esportivos';
        END IF;
        IF d->'lifecycle'->'startedAt' IS DISTINCT FROM COALESCE(current_doc->'lifecycle'->'startedAt','null'::jsonb)
           OR jsonb_typeof(d->'lifecycle'->'endedAt') IS DISTINCT FROM 'string' THEN
            RAISE EXCEPTION 'Data de encerramento inválida';
        END IF;
        PERFORM (d->'lifecycle'->>'endedAt')::timestamptz;

        previous_history_count := jsonb_array_length(COALESCE(current_doc->'history','[]'::jsonb));
        IF jsonb_array_length(d->'history') <> LEAST(previous_history_count + 1, 20) THEN
            RAISE EXCEPTION 'O encerramento precisa adicionar exatamente um arquivo histórico';
        END IF;
        expected_history := (
            SELECT COALESCE(jsonb_agg(h ORDER BY ord),'[]'::jsonb)
              FROM jsonb_array_elements(COALESCE(current_doc->'history','[]'::jsonb)) WITH ORDINALITY AS x(h,ord)
             WHERE ord > CASE WHEN previous_history_count >= 20 THEN 1 ELSE 0 END
        );
        IF (
            SELECT COALESCE(jsonb_agg(h ORDER BY ord),'[]'::jsonb)
              FROM jsonb_array_elements(d->'history') WITH ORDINALITY AS x(h,ord)
             WHERE ord < jsonb_array_length(d->'history')
        ) IS DISTINCT FROM expected_history THEN
            RAISE EXCEPTION 'O histórico anterior não pode ser alterado no encerramento';
        END IF;

        archive_snapshot := d->'history'->(jsonb_array_length(d->'history')-1);
        IF jsonb_typeof(archive_snapshot) IS DISTINCT FROM 'object'
           OR jsonb_typeof(archive_snapshot->'id') IS DISTINCT FROM 'string'
           OR archive_snapshot->'name' IS DISTINCT FROM current_doc->'name'
           OR archive_snapshot->'startedAt' IS DISTINCT FROM current_doc->'lifecycle'->'startedAt'
           OR archive_snapshot->'endedAt' IS DISTINCT FROM d->'lifecycle'->'endedAt'
           OR archive_snapshot->'draw' IS DISTINCT FROM current_doc->'draw'
           OR archive_snapshot->'groups' IS DISTINCT FROM current_doc->'groups'
           OR archive_snapshot->'matches' IS DISTINCT FROM current_doc->'matches'
           OR archive_snapshot->'settings' IS DISTINCT FROM current_doc->'settings'
           OR archive_snapshot->'knockout' IS DISTINCT FROM current_doc->'knockout'
           OR jsonb_typeof(archive_snapshot->'teams') IS DISTINCT FROM 'array'
           OR jsonb_typeof(archive_snapshot->'players') IS DISTINCT FROM 'array'
           OR EXISTS (
               SELECT 1 FROM jsonb_array_elements(COALESCE(archive_snapshot->'players','[]'::jsonb)) AS x(p)
                WHERE p ? 'rating' OR p ? 'photo'
           )
           OR EXISTS (
               SELECT 1 FROM jsonb_array_elements(COALESCE(archive_snapshot->'teams','[]'::jsonb)) AS x(t)
                WHERE t ? 'crest'
           ) THEN
            RAISE EXCEPTION 'Arquivo histórico inválido ou com dados privados';
        END IF;
        IF jsonb_array_length(archive_snapshot->'teams') <> team_count
           OR jsonb_array_length(archive_snapshot->'players') <> player_count
           OR EXISTS (
               SELECT 1 FROM jsonb_array_elements(archive_snapshot->'teams') AS x(t)
                WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(current_doc->'teams') c
                                   WHERE c->>'id'=t->>'id' AND c->>'name'=t->>'name')
           )
           OR EXISTS (
               SELECT 1 FROM jsonb_array_elements(archive_snapshot->'players') AS x(p)
                WHERE NOT EXISTS (SELECT 1 FROM jsonb_array_elements(current_doc->'players') c
                                   WHERE c->>'id'=p->>'id' AND c->>'name'=p->>'name')
           ) THEN
            RAISE EXCEPTION 'Equipes ou atletas do arquivo histórico não correspondem ao campeonato';
        END IF;
    ELSIF old_status = 'ended' THEN
        -- Depois de encerrado, só é permitido preparar outra edição sem tocar no arquivo.
        IF new_status <> 'preparation'
           OR d->'lifecycle'->'startedAt' IS DISTINCT FROM 'null'::jsonb
           OR d->'lifecycle'->'endedAt' IS DISTINCT FROM 'null'::jsonb
           OR d->'history' IS DISTINCT FROM COALESCE(current_doc->'history','[]'::jsonb)
           OR d->'draw' IS DISTINCT FROM 'null'::jsonb
           OR d->'groups' IS DISTINCT FROM '[]'::jsonb
           OR d->'matches' IS DISTINCT FROM '[]'::jsonb
           OR d->'knockout' IS DISTINCT FROM '{"rounds":[],"championTeamId":null}'::jsonb
           OR (d-'lifecycle'-'draw'-'groups'-'matches'-'knockout')
              IS DISTINCT FROM
              (current_doc-'lifecycle'-'draw'-'groups'-'matches'-'knockout') THEN
            RAISE EXCEPTION 'Campeonato encerrado: prepare uma nova edição sem alterar o histórico';
        END IF;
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
        IF d->'history' IS DISTINCT FROM COALESCE(current_doc->'history','[]'::jsonb) THEN
            RAISE EXCEPTION 'O histórico só pode ser alterado ao encerrar um campeonato';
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
        -- Cada gol precisa apontar para atleta e equipe válidos do sorteio oficial.
        IF EXISTS (
            SELECT 1
              FROM jsonb_array_elements(d->'matches') AS mx(m)
              CROSS JOIN LATERAL jsonb_array_elements(COALESCE(mx.m->'goals','[]'::jsonb)) AS gx(g)
             WHERE jsonb_typeof(gx.g) IS DISTINCT FROM 'object'
                OR jsonb_typeof(gx.g->'id') IS DISTINCT FROM 'string'
                OR jsonb_typeof(gx.g->'playerId') IS DISTINCT FROM 'string'
                OR jsonb_typeof(gx.g->'teamId') IS DISTINCT FROM 'string'
                OR gx.g->>'teamId' NOT IN (mx.m->>'homeTeamId',mx.m->>'awayTeamId')
                OR NOT EXISTS (
                    SELECT 1 FROM jsonb_array_elements(d->'draw'->'queue') q
                    WHERE q->>'player'=gx.g->>'playerId'
                      AND q->>'team'=gx.g->>'teamId'
                )
                OR (gx.g ? 'minute' AND gx.g->'minute' <> 'null'::jsonb
                    AND (jsonb_typeof(gx.g->'minute') IS DISTINCT FROM 'number'
                         OR (gx.g->>'minute')::numeric NOT BETWEEN 1 AND 130
                         OR trunc((gx.g->>'minute')::numeric) <> (gx.g->>'minute')::numeric))
        ) THEN
            RAISE EXCEPTION 'Gol associado a jogador, equipe ou minuto inválido';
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
        ),
        'history',
        COALESCE(current_doc->'history','[]'::jsonb)
    );

    -- Normaliza partidas antigas para o novo formato de eventos e status.
    current_doc := jsonb_set(
        current_doc,
        '{matches}',
        (
            SELECT COALESCE(
                jsonb_agg(
                    m || jsonb_build_object(
                        'goals',
                        CASE WHEN jsonb_typeof(m->'goals')='array' THEN m->'goals' ELSE '[]'::jsonb END,
                        'status',
                        CASE
                            WHEN jsonb_typeof(m->'status')='string' THEN m->'status'
                            WHEN m->'homeScore' IS NOT NULL AND m->'homeScore'<>'null'::jsonb
                             AND m->'awayScore' IS NOT NULL AND m->'awayScore'<>'null'::jsonb
                            THEN '"finished"'::jsonb
                            ELSE '"scheduled"'::jsonb
                        END
                    ) ORDER BY ord
                ),
                '[]'::jsonb
            )
            FROM jsonb_array_elements(COALESCE(current_doc->'matches','[]'::jsonb))
                 WITH ORDINALITY AS x(m,ord)
        ),
        true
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
