# Arena Corporativa V0.6.8 — regras configuradas dentro do Sorteio oficial

## Alteração da V0.6.8
- A configuração de regras foi retirada da aba Preparação.
- Na aba **Arena de sorteio > Sorteio oficial**, a Organização encontra o botão **CONFIGURAR REGRAS** logo abaixo do banner da cerimônia e antes dos modos de sorteio.
- O botão abre uma tela própria de configuração, dentro da mesma aba. Depois de validar ou ajustar as escolhas, **SALVAR E VOLTAR AO SORTEIO** retorna aos controles para iniciar o sorteio manual, automático ou instantâneo.
- As regras continuam privadas na sessão da Organização. Os jogadores direcionados permanecem na ordem aleatória original de revelação, misturados aos demais; somente a atribuição de equipe é ajustada. Não há marcação de capitão, jogador fixo ou distribuição especial na apresentação pública.
- O botão não aparece para Torcedores, após o sorteio começar ou quando a competição não está na fase de preparação.
- Não há migração SQL nova. Requer a migração V0.6.5 já aplicada no Supabase.
- Testes de navegador cobrem a localização do botão, abertura/retorno, persistência das escolhas durante a navegação, os três modos de sorteio e a ausência das regras na visualização do Torcedor.

## Atualização
Preserve seu `js/cloud-config.js`, imagens e personalizações locais. Faça backup, substitua os arquivos do projeto pelos arquivos desta versão e teste primeiro em homologação. Não execute novamente os SQLs anteriores. A validação automatizada usa Supabase simulado e não substitui o teste no projeto Supabase real.

Arquivos alterados nesta versão: `js/adjustment.js`, `js/views.js`, `js/app.js`, `css/competition.css`, `README.md` e `tests/test_adjustment_browser.py`.

---

# Histórico V0.6.7 — Regras antes do sorteio

- Na V0.6.7, as regras opcionais apareciam na aba Preparação e Sorteio oficial. A V0.6.8 concentra a configuração exclusivamente em Sorteio oficial.
- Fixe jogadores, separe capitães e distribua os atletas de 1 estrela. Valide se quiser; todos os três modos validam e aplicam as regras antes da primeira revelação. Sem regras, o sorteio original é usado.
- As regras permanecem apenas na sessão do Organizador, inclusive ao navegar entre as abas. São descartadas ao concluir a preparação da fila, sair ou recarregar a página. A fila final é salva normalmente no Supabase, sem marcações de regras. Para mudar a distribuição já sorteada, use o reinício de sorteio existente, se permitido.
- Resultado e Elencos exibem os atletas revelados com fotos clicáveis (iniciais quando não há foto). O perfil Torcedor não exibe avaliação, estrelas ou regras do campeonato oficial. O sorteio rápido independente mantém a avaliação que o próprio usuário informa.
- Não há migração SQL nova: requer a migração V0.6.5 já aplicada. Preserve cloud-config.js e personalizações locais; não rode scripts antigos.
- Teste primeiro em homologação. O SDK simulado não substitui a validação no Supabase real.

---

# Histórico V0.6.6 — Ajuste opcional de elencos

## Como usar
- Conclua o sorteio oficial (manual, automático ou instantâneo).
- Em Arena de Sorteio > Resultado, abra AJUSTAR ELENCOS > CONFIGURAR REGRAS DE DISTRIBUIÇÃO.
- Escolha TIME FIXO para qualquer jogador, marque até tantos capitães quanto equipes e/ou ative DISTRIBUIR JOGADORES DE 1 ESTRELA. As três regras são opcionais e podem ser combinadas.
- Gere a prévia. Ela apresenta as médias antes e depois, os jogadores movidos e todos os novos elencos. Se as restrições forem incompatíveis, a Arena informa o conflito sem gravar alterações.
- Confirme para publicar os novos elencos no Supabase. O sorteio permanece concluído e a ordem original de revelação é mantida. Se houver grupos já montados, eles serão limpos (com confirmação) para redistribuição posterior. O ajuste fica bloqueado após o início do campeonato e quando existem partidas.
- Com a regra de 1 estrela ativa, a quantidade desses atletas por equipe difere no máximo em um. Se a quantidade de jogadores de 1 estrela for igual à quantidade de equipes, haverá exatamente um por equipe.
- A marcação de capitão e de time fixo vale para a operação atual de ajuste; não é cargo oficial permanente nem regra gravada para outros sorteios. Para outro ajuste, selecione novamente as restrições. Somente a distribuição confirmada fica salva. O torcedor não recebe as opções de ajuste nem as avaliações individuais na projeção pública existente.
- O algoritmo resolve primeiro a viabilidade das restrições e a diferença máxima de um atleta por equipe, depois busca melhorar as médias técnicas com várias distribuições e trocas. A minimização das diferenças técnicas é heurística, não uma garantia de ótimo global; restrições podem piorar o equilíbrio e a prévia informa isso. Nenhuma mudança é aplicada sem confirmação.

## Atualização
Esta versão usa o mesmo formato `draw.index` e `draw.queue` da V0.6.5, sem nova migração SQL. A migração V0.6.5 deve estar instalada no Supabase. Preserve seu `js/cloud-config.js` atual e qualquer personalização feita diretamente no GitHub/VS Code (inclusive imagens). Faça backup, substitua os arquivos e teste antes de publicar. Base: ZIP completo V0.6.5, não uma cópia verificada do repositório remoto.

Arquivos alterados: `index.html`, `js/views.js`, `js/app.js`, `css/competition.css`; novo `js/adjustment.js` e testes `tests/test_adjustment.js`, `tests/test_adjustment_browser.py`. O código de sorteio original e as funções SQL existentes não foram modificados.

Testes novos: `node tests/test_adjustment.js`; `python tests/test_adjustment_browser.py`. A integração remota real não foi testada; o teste de navegador usa Supabase simulado e modo local.

---

# Arena Corporativa — V0.6.5 | Campeonato ao vivo, artilharia e histórico

## Novidades da V0.6.5
- O menu Campeonato agora tem confrontos funcionais: geração automática de partidas em turno único para cada grupo e final direta quando existem duas equipes.
- A Organização pode salvar o placar de cada partida, registrar gols por equipe, jogador e minuto, finalizar ou reabrir partidas e desfazer um gol lançado incorretamente.
- Cada gol registrado incrementa o placar automaticamente. A classificação e a artilharia são recalculadas no mesmo salvamento. A edição manual do placar altera a classificação; para creditar um goleador, registre também o evento do gol.
- A classificação usa o formato da referência enviada: POS, EQUIPE, PTS, J, V, E, D, GP, GC e SG. Há uma tabela separada para cada grupo, com todos os grupos exibidos na aba Grupos.
- A aba Artilharia apresenta os goleadores e a quantidade de gols, disponível também para o Torcedor.
- A aba Histórico permite consultar campeonatos encerrados, suas equipes, grupos, classificação final, resultados de todas as partidas, eventos de gols e artilharia. O histórico arquiva todas as partidas geradas nesta versão; o módulo Mata-mata continua como etapa futura do projeto.
- Ao encerrar um campeonato, a Arena salva automaticamente um arquivo histórico compacto. O histórico mantém até 20 edições e não armazena notas técnicas, fotos ou escudos dos atletas.
- Após o encerramento, a Organização pode preparar uma nova edição. Jogadores e equipes são preservados; sorteio, grupos e partidas são reiniciados, sem apagar o histórico.
- A projeção pública do Supabase recebe placares e eventos de gols, permitindo que o Torcedor acompanhe as atualizações via Realtime e consulta periódica.

## Atualização do Supabase — obrigatória para modo conectado
1. Faça backup do banco e teste primeiro em um projeto de homologação.
2. No SQL Editor do Supabase, execute **uma única vez** `database/migration_v065.sql`, após a migração V0.6.3 já aplicada.
3. A migração adiciona o histórico ao documento oficial, publica os eventos de gols e atualiza as regras de gravação para permitir arquivar campeonatos e preparar novas edições sem desbloquear um campeonato encerrado.
4. Não execute novamente `database/setup.sql`, `migration_v061.sql` ou `migration_v063.sql`.
5. Preserve seu `js/cloud-config.js` atual, publique os arquivos V0.6.5 e valide primeiro com atletas e resultados fictícios.

A migração SQL não foi executada em um Supabase real neste ambiente. Os testes de integração usam um SDK simulado; a aplicação real da migração, as políticas RLS e o Realtime precisam ser homologados no projeto Supabase.

## Testes da entrega
- `node --check` nos arquivos JavaScript.
- `node tests/test_championship.js`: geração de confrontos, classificação, artilharia, arquivo histórico e preparação de nova edição.
- `python tests/test_championship_browser.py`: placares, gols, classificação, artilharia, histórico e nova edição em navegador local e Supabase simulado.
- Os testes anteriores de sorteio, grupos, ciclo de vida, navegador e integração simulada também foram executados.

## Estrutura relevante
- `js/store.js`: partidas, classificação, artilharia e snapshots históricos.
- `js/views.js`: confrontos, tabelas de grupo, artilharia e consulta do histórico.
- `js/app.js`: registro de placares e gols, encerramento e nova edição.
- `js/cloud.js`: sincronização dos novos dados oficiais.
- `database/migration_v065.sql`: atualização incremental do Supabase.
- `tests/`: testes de lógica e navegador.

---

# Arena Corporativa — V0.6.2 | Grupos e integração Supabase

A URL e a chave publicável fornecidas permanecem em `js/cloud-config.js`. A base Supabase já recebeu a migração V0.6.1. Não execute novamente `database/setup.sql` nem a migração. Os arquivos de configuração anteriores estão preservados no ZIP V0.4. Não há senhas ou chaves secretas nesta entrega.

## Como testar
1. Extraia todo o ZIP, abra a pasta `arena_corporativa` e mantenha a estrutura de pastas.
2. Para teste rápido, abra `index.html` no navegador com internet. Recomendamos servir por HTTP local (na pasta extraída, execute `python -m http.server 8000` e abra `http://localhost:8000/`) ou HTTPS em hospedagem estática. O HTML independente V0.5 também pode ser usado para teste inicial; se o navegador bloquear a origem file://, use o servidor HTTP.
3. Entre primeiro como Torcedor; deve aparecer SINCRONIZADO. Entre como Organização com seu e-mail e senha criados em Authentication. A conta precisa estar na tabela `public.arena_admins`.
4. Valide o cadastro com um atleta fictício, em um campeonato de teste. Abra Torcedor em outro navegador ou janela privativa e confira o atleta; remova o atleta de teste pelo perfil Organização ao terminar. Não importe dados reais antes da homologação.
5. Teste o Sorteio rápido nos dois perfis: não deve alterar os cadastros oficiais.
6. Se o login falhar, copie apenas a mensagem de erro (sem senhas ou tokens). Não execute scripts de exclusão nem recrie o banco.

## Estado da homologação
A configuração foi inserida; a consulta HTTPS de leitura ao endpoint público foi tentada, mas falhou por resolução DNS no ambiente de desenvolvimento. Não foi possível confirmar a validade da chave, a existência da tabela remotamente, a autorização do usuário, Realtime, Storage ou gravações reais. A autorização do ADM é uma etapa separada da criação em Authentication. Testes locais utilizam um SDK simulado, nunca o banco real. O modo conectado exige internet, inclusive para a biblioteca Supabase JS. O restante do escopo não foi ampliado nesta versão. As notas da V0.4 abaixo continuam válidas, exceto pela configuração já preenchida e a disponibilidade do HTML avulso configurado para teste.

---

# Arena Corporativa — V0.4 | Base V0.3 + integração Supabase

## Abrir
Extraia o ZIP e abra `index.html` em Chrome/Edge/Firefox. Para desenvolvimento, pode servir a pasta com `python -m http.server 8000`. A versão HTML avulsa também é disponibilizada para avaliação visual; não é necessária instalação.

## Entrega da etapa anterior (V0.3 — histórico)
Sete menus, incluindo Sorteio rápido disponível para Organização e Torcedor; abas internas, tela de acesso demonstrativo, responsividade, dashboard, filtros funcionais de busca/avaliação/situação/ordenação de atletas, controles de formulário refinados, atletas (cadastro, fotografia, importação simples de nomes separados por linha/vírgula/ponto e vírgula, avaliação), equipes (2–16, nomes e escudos), sorteio oficial local com equilíbrio heurístico técnico e por quantidade, revelação cinematográfica, progresso, CSV e backup JSON de exportação. O Sorteio rápido permite informar nomes, nível técnico de 1 a 5 estrelas e quantidade de 2 a 16 times; valida campos e nomes duplicados; distribui todos os jogadores de uma vez, mantendo diferença máxima de um atleta entre equipes e otimizando as médias técnicas; apresenta cards dos times com elencos e médias; permite refazer e exportar o resultado em CSV. O modo rápido é independente do sorteio oficial e dos cadastros principais. Os dados são guardados localmente no navegador. O botão Carregar exemplo cria 16 atletas fictícios avaliados. Dados armazenados no navegador (localStorage), sujeitos a limites de quota. Não usar para evento oficial nesta etapa. Não há autenticação real: os perfis são apenas uma simulação de interface, não segurança. Avaliações individuais ocultas na visualização Torcedor por decisão provisória. Supabase, sincronização entre aparelhos, campeonato, ranking, regulamento, galeria, Excel, restauração, áudio e cerimônia de campeão ainda pendentes. Abas pendentes identificadas. O sorteio define o resultado antes de revelar e bloqueia mudanças de inscritos/equipes até refazer. Equilíbrio técnico é heurístico, não garante ótimo matemático. Importação simples, sem suporte a CSV complexo com separadores dentro de campos entre aspas.

## Identidade e créditos
Logo do HTML original; foto de estádio do ZIP fornecido; túnel original via Wikimedia Commons (Hzh, CC BY-SA 4.0, com enquadramento e sobreposição CSS): https://commons.wikimedia.org/wiki/File:Players%27_tunnel_at_Tottenham_Hotspur_Stadium,_view_towards_pitch.jpg . O túnel depende da internet, com fundo CSS alternativo se indisponível. Conceitos de wipe, cortina, revelação radial e camadas inspirados em https://www.sliderrevolution.com/resources/css-page-transitions/ — implementação CSS própria, sem plugin comercial ou cópia de CodePen. Prefere movimento reduzido respeitado.

## Organização
- `css/base.css`: layout e componentes.
- `css/motion.css`: transições e animações.
- `css/refinement.css`: refinamento de inputs, filtros, selects, checkboxes, botões, abas e tabelas.
- `css/competition.css`: telas e componentes da fase de grupos.
- `js/store.js`: estado local, sorteio, regras de formato e distribuição dos grupos.
- `js/views.js`: menus, abas e telas.
- `js/cloud.js`: autenticação, leitura, gravação RPC, Storage e Realtime, incluindo os campos novos do campeonato.
- `js/app.js`: navegação, gravação e eventos.
- O sorteio rápido usa `quickDraft`, `quickTeamCount` e `quickResult` no estado local, sem alterar os dados do campeonato oficial.
- `assets/`: imagens.

Os dois arquivos originais não foram alterados. A seção V0.4 abaixo atualiza este histórico.

# V0.4 — Integração Supabase (pré-produção)

Preserva as telas e os sete menus da V0.3. Sem configuração, inicia como demonstração local. Com configuração, o administrador autentica por e-mail e senha e precisa estar autorizado em `arena_admins`; o torcedor consulta a projeção pública sem senha. Essa escolha mantém amistosos acessíveis e não publica notas individuais ou a fila futura do sorteio. Nomes, fotos, escudos e convocações reveladas ficam públicos; confirme autorização de uso de imagem e dados antes de publicar. Amistosos são locais e não são enviados ao Supabase. Em um mesmo navegador, o rascunho rápido é compartilhado entre os dois perfis.

## Ativação
1. Crie um projeto Supabase dedicado em https://supabase.com/dashboard. Use um projeto de teste primeiro.
2. Em SQL Editor, execute `database/setup.sql` uma vez. O script cria as tabelas, RLS, RPC de gravação com revisão, projeção pública, Storage e publicação Realtime. Se ocorrer erro, não continue até corrigir.
3. Em Authentication > Users, crie um usuário com e-mail e senha. Copie seu UUID e, no SQL Editor, execute `insert into public.arena_admins(user_id) values ('UUID-DO-USUARIO');` substituindo o valor. Desative cadastro público se não precisar dele. Use senha forte.
4. Em `js/cloud-config.js`, preencha a URL do projeto (`https://...supabase.co`) e a chave **publicável** (`sb_publishable_...`) ou a chave legada `anon`. Nunca use `service_role` ou `sb_secret_...` no navegador. Não envie senha ou chave secreta no chat.
5. Sirva a pasta extraída por HTTP para teste local (`python -m http.server 8000`) ou hospedagem estática HTTPS. Abra `index.html` pelo endereço servido. A biblioteca Supabase JS é carregada por CDN quando configurada; precisa de internet. O HTML independente é apenas demonstração, não o arquivo recomendado para publicação.
6. Valide com dois navegadores distintos: admin autorizado, usuário autenticado não autorizado, torcedor sem sessão. Cadastre atletas, altere estrelas e escudos, inicie e revele o sorteio; verifique que o torcedor vê só os dados públicos. Simule dois administradores e conflito de revisão. Teste upload, perda de conexão, atualização e saída. Confirme no console de rede que o perfil público não recebe a fila futura nem estrelas. Faça um amistoso e confirme que a revisão oficial não muda.

## Decisões e limitações
- Documento JSONB único para esta fase, com revisão otimista e atualização da projeção pública na mesma transação. O esquema relacional definitivo de partidas/estatísticas ainda não foi implementado; validação integral das regras de negócio no banco também permanece pendente. Apenas administradores autorizados podem chamar a RPC de gravação. O modo cloud não importa automaticamente os dados locais antigos.
- O torcedor acompanha mudanças via Realtime e consulta periódica a cada 12 segundos como contingência; não recebe automaticamente a animação cinematográfica em seu dispositivo. O administrador grava com controle de versão e não recebe atualização automática de outros administradores; em conflito, recarrega o estado e pede nova tentativa. Use um organizador por vez durante a cerimônia.
- Fotos/escudos novos são enviados para bucket público `arena-media`; somente administradores podem fazer uploads. O backup JSON guarda referências aos arquivos; não é backup completo da mídia. Restauração, remoção de arquivos órfãos e migração de dados locais são etapas futuras. Não publicar mídia sensível.
- O SQL e as políticas foram revisados, mas não executados em um Supabase real nesta entrega. Não se trata de homologação de segurança nem autorização para uso oficial. O SDK/CDN, RLS, Storage e Realtime reais precisam ser verificados em ambiente de teste.
- Testes executados: `node tests/test_balance.js` (6 combinações), `node --check` em todos os JS, `python tests/test_browser.py` (Chromium, HTML em memória, armazenamento simulado, SDK simulado; não exige servidor). Os testes de navegador verificam login de sucesso simulado, cadastro fictício, pesquisa, sorteio oficial, troca de perfil, sorteio rápido e projeção pública simulada. Não verificam o banco real nem o armazenamento real.

Documentação oficial: https://supabase.com/docs/guides/realtime/postgres-changes ; https://supabase.com/docs/guides/storage/security/access-control ; https://supabase.com/docs/guides/auth/architecture .


---

# V0.6.2 — Gerenciamento de grupos

Esta etapa amplia o cliente para sincronizar `settings`, `groups`, `matches` e `knockout` além dos quatro campos da V0.5. Mantém o documento JSONB e a RPC `arena_commit` da migração V0.6.1.

## Formato automático aprovado
- 2 equipes: final direta, sem fase de grupos.
- 3–4 equipes: grupo único; os dois primeiros avançam à final.
- 5–8 equipes: 2 grupos; os dois primeiros de cada grupo avançam às semifinais.
- 9–12 equipes: 3 grupos; os dois primeiros e os dois melhores terceiros avançam às quartas.
- 13–16 equipes: 4 grupos; os dois primeiros de cada grupo avançam às quartas.
- Turno único na fase de grupos; 3 pontos por vitória, 1 por empate e 0 por derrota.

## Funcionalidades desta etapa
- Tela Grupos dentro do menu Campeonato.
- Bloqueio da geração até o sorteio oficial estar concluído.
- Distribuição automática por serpentina, usando a média técnica dos elencos para ordenar os cabeças de grupo.
- Distribuição de quantidade equilibrada de equipes entre grupos.
- Reorganização manual das equipes entre grupos, exclusiva da Organização.
- Leitura pública dos grupos para Torcedores.
- Proteção contra reorganização depois que partidas existirem.
- Reiniciar o sorteio oficial também limpa grupos, partidas e mata-mata derivados daquele sorteio.

## Limites desta etapa
A geração de confrontos, calendário, placares, classificação e mata-mata ainda não está implementada nesta versão. As abas correspondentes continuam identificadas como próximas etapas. Com os dois times atuais, a tela apresenta final direta. Para gerar grupos, é necessário concluir o sorteio oficial e ter de 3 a 16 equipes.

## Atualização
A migração SQL V0.6.1 precisa estar aplicada antes de publicar esta versão. O cliente usa os campos novos existentes no documento privado e na projeção pública. Não execute novamente `database/setup.sql` ou a migração V0.6.1.


## Testes executados na V0.6.2
- `node --check` em todos os arquivos JavaScript.
- `node tests/test_balance.js`: equilíbrio do Sorteio rápido.
- `node tests/test_competition.js`: regras de 2 a 16 equipes, distribuição sem duplicidade e diferença máxima de uma equipe entre grupos.
- `python tests/test_browser.py`: fluxos locais e Supabase simulado; inclui final direta com 2 equipes, geração de 2 grupos com 5 equipes, movimentação manual e leitura pública dos grupos.
- Esses testes automatizados usam ambiente local ou Supabase simulado. Não substituem a validação final desta nova versão no projeto Supabase real.

---

# V0.6.3 — Gestão de atletas e ciclo do campeonato

## Atualização de um projeto existente (V0.6.2 + migração V0.6.1 aplicada)
1. Faça backup JSON na Organização e, se possível, backup do banco e da mídia. Guarde uma cópia da versão atual do repositório. O backup JSON contém referências de fotos, não os arquivos de mídia.
2. Feche as abas da Arena nas versões antigas e interrompa gravações durante a atualização.
3. No SQL Editor do Supabase, execute **somente** `database/migration_v063.sql` uma vez. Não execute novamente `database/setup.sql` nem V0.6.1. O script é transacional e preserva os dados atuais. O resultado deve apresentar o mesmo estado em ambas as projeções e revisões iguais.
4. Copie os arquivos da atualização para as mesmas pastas do repositório local, mantendo `js/cloud-config.js` e os assets originais. Os arquivos fornecidos têm como base o ZIP V0.6.2; compare antes de sobrescrever caso tenha mudanças próprias.
5. Teste localmente via Live Server do VS Code, ou `python -m http.server 8000` na raiz do projeto. Depois publique via GitHub. Recarregue com Ctrl+F5. Após a migração, clientes antigos não podem gravar; use a V0.6.3.

## Regras
- Organização pode editar nome e substituir fotografia antes e depois do sorteio, sem desfazer a convocação. Excluir um atleta após o sorteio exige confirmação e invalida a convocação, grupos, confrontos e mata-mata derivados.
- Alterar quantidade (2 a 16 equipes) exige confirmação; mantém os atletas e avaliações, conserva equipes não removidas e descarta a convocação e fases derivadas. Refazer o sorteio usa distribuição por quantidade (diferença máxima 1) e busca reduzir a diferença de médias técnicas por trocas locais. Não é garantia de ótimo global.
- Se estiver em andamento sem resultados registrados, a alteração estrutural volta à preparação. Com placares registrados, não é permitido refazer o sorteio ou alterar a composição nesta versão. Nome e foto continuam editáveis até o encerramento.
- Iniciar exige todos os atletas avaliados e sorteio oficial completo, com equipes válidas, não vazias. Encerrar é possível inclusive durante a preparação ou sorteio incompleto; não cria campeão artificialmente. Estado encerrado preserva os dados e impede gravações oficiais pela RPC. Não há reabertura nesta versão. Ambos os perfis podem consultar os dados finais e usar o sorteio rápido independente.
- Foto ampliada: clique na miniatura, feche com X, Esc ou clique fora. A troca/exclusão de foto do cadastro não elimina o arquivo antigo do bucket público; limpeza de mídia é uma tarefa administrativa separada. Não publique fotos sem autorização.
- Data de início/encerramento registrada com o relógio do navegador. O estado é persistido no Supabase e publicado aos torcedores. A geração de confrontos e lançamento de placares ainda são etapas futuras, como na V0.6.2.
- A migração rejeita gravações sem o novo campo `lifecycle` (clientes antigos) e mantém as permissões RLS existentes. A função SQL precisa ser homologada no Supabase real antes da publicação. Os testes simulados não validam o SQL nem o armazenamento real.

## Testes realizados
- `node --check` em todos os JS; `node tests/test_balance.js`; `node tests/test_competition.js`; `node tests/test_lifecycle.js` (28 combinações de sorteio oficial).
- `python tests/test_browser.py` e `python tests/test_lifecycle_browser.py` em Chromium, com armazenamento local e SDK Supabase simulado.
