# Groundwork Simulator — dossiê completo

> Pesquisa feita em 08/12/2026 a partir da página oficial, Steam/SteamDB, notas de atualização oficiais, análises da imprensa e reviews de jogadores.
> O jogo do print que você mandou (Reel do @lorenzoofr) é **Groundwork Simulator**, da XYZ STUDIO — simulação de mineração de ouro com máquinas pesadas, em Acesso Antecipado na Steam desde 22/10/2026.

---

## 1. Ficha técnica

| Item | Dado |
|---|---|
| Nome | **Groundwork Simulator** |
| Desenvolvedora / Publicadora | **XYZ STUDIO** (mesma empresa nos dois papéis; é o primeiro jogo do estúdio) |
| Gêneros | Simulação, sandbox, "job simulator", mineração, física, construção, mundo aberto, economia/gestão de recursos |
| Lançamento (Acesso Antecipado) | **22 de outubro de 2026** |
| Plataformas | **Windows** (Steam) e **macOS Apple Silicon** — não existe versão para console, Linux ou celular |
| App ID Steam | 5306540 |
| Preço cheio no Brasil | **R$ 83,99** (US$ 24,99) — o dev afirma que **não vai mudar o preço base no lançamento final** |
| Promoções já registradas | −20% no lançamento (US$ 19,99) e −30% entre 02 e 06/12/2026 (US$ 17,49; ~R$ 58,79 no câmbio de preço regional) |
| Modos | Um jogador + **co-op on-line até 4 jogadores** (a FAQ oficial também cita **LAN**) |
| Microtransações | Nenhuma — compra única; um único pacote, com atualizações inclusas |
| Idiomas | **30 idiomas de interface/legenda, incluindo Português (Brasil)**; áudio completo **só em inglês** |
| Controle | Suporte total a gamepad (Xbox; DualShock/DualSense via USB), **volante e joystick** (Thrustmaster, Saitek Heavy Equipment Wheel, SimTask FarmStick etc.) |
| Acessibilidade | Volume separado, dificuldade ajustável, salvar a qualquer momento, "jogável sem exigir reflexo rápido" |
| Uso de IA generativa | **Declarado na Steam:** "ferramentas de IA generativa foram usadas para auxiliar em alguns assets" (nível 3/"moderado" na PCGamingWiki) |
| Duração do Early Access | Estimativa oficial: **3 a 6 meses** |
| Distribuição | Steam (Family Sharing liberado); sem demo |

Requisitos (oficiais):

| | Mínimo | Recomendado |
|---|---|---|
| SO | Windows 10 64-bit | Windows 11 64-bit |
| CPU | i5-8400 / Ryzen 5 2600 | i5-12400 / Ryzen 5 5600 |
| RAM | 16 GB | 24 GB |
| GPU | GTX 1070 8 GB | RTX 3060 8 GB / RX 6600 8 GB |
| DirectX | 12 | 12 |
| Disco | 10 GB | 10 GB |
| Mac | Apple M4, 16 GB, macOS Tahoe+ (Intel Mac **não** suportado) | Apple M5 Pro, 24 GB |

> A própria Steam avisa: "a física detalhada de solo e água pesa muito na CPU — o jogo é exigente mesmo que os gráficos sugiram o contrário". Esse é o ponto mais criticado da ficha técnica.

---

## 2. O que é o jogo, em uma frase

Um simulador de **garimpo/mineração de ouro industrial em mundo aberto** onde o protagonista real não é o ouro, e sim **o barro**: você recebe terreno virgem, opera escavadeira, pá carregadeira, trator de esteira, caminhão basculante, sonda e planta de lavagem, e precisa **transformar mato e barranco num canteiro de mineração funcional** — sozinho ou com até 3 amigos.

Loop central:

**Sondar → escolher a jazida → abrir acesso → escavar → transportar → lavar → concentrar → vender o ouro → reinvestir em máquina/planta → mudar de canteiro.**

Slogan oficial: *"Move earth. Recover gold."*

---

## 3. Sistemas, um por um

### 3.1 Prospecção (onde tem ouro)
- Você explora o mapa e usa uma **sonda montada em caminhão (DR-64 "US Drill Truck")** para fazer furos de teste.
- A sonda informa camadas e concentração; o jogo tem um **"Gold Map"** (mapa de ouro) e a aba de **"Rumour Trails"** (pistas/rumores) no diário de campo.
- No tutorial a sonda é oferecida em **aluguel introdutório** — ou seja, o jogo te empurra a testar antes de cavar.
- Dados de comunidade (não oficiais): a faixa mais rica tende a ficar ~1–3 m abaixo da superfície, e cavar na argila estéril abaixo disso rende quase nada. Trate como dica de jogador, não como regra documentada.

### 3.2 Escavação e terreno deformável
- **Cada caçamba altera o terreno de forma permanente**: valas, rampas, taludes e pilhas que você cria viram o "mapa" que os próximos caminhões vão usar. Um acesso mal aberto = caminhão atolando depois.
- **Física hidráulica simulada**: ângulo da caçamba, potência disponível, resistência do material e peso da carga importam. Não existe "animação pronta de cavar".
- O trator de esteira tem **controle de lâmina (float/grade control)**, inclinação da lâmina, e o terreno registra marcas de esteira/pneu.
- Reviews de operadores reais elogiam justamente isso: a relação entre **inclinação (grade) e fio de corte** é considerada melhor que a de concorrentes como *Out of Ore* e *Construction Simulator*.

### 3.3 Transporte, lama e tração (a parte "SnowRunner")
- Lama, aclive, piso irregular e carga pesada afetam tração; **atolar é parte do jogo**.
- Existe **caminhão de recuperação com guincho** para tirar máquina atolada.
- Máquinas são movidas entre canteiros em **prancha (low-loader)** — encaixar a máquina na carreta é um minijogo de precisão.
- Reviews: essa deformação de lama no estilo *MudRunner* é amada por uns e detestada por outros (há pedidos de um toggle para desligar).

### 3.4 Água (o sistema mais elogiado)
- **Bombas + mangueiras** com conexões reais: você posiciona a bomba na fonte (rio/lago), liga a captação, leva até um **lagoa de retenção (holding pond)** e da lagoa até a planta.
- A água é física: dá para **represar, romper barragem, esvaziar poço** e alagar o canteiro se deixar a bomba do rio ligada.
- Equipamentos: bomba portátil ("Industrial Water Pump", ~100 L/s / 6.000 L/min), **Water Pump Pro** rebocável a diesel (5× a vazão da portátil, adicionada no patch 0.1.3.3).
- Reviews chamam a água de "chefs kiss": nenhum concorrente direto tinha isso.

### 3.5 Cadeia de lavagem e recuperação de ouro
1. Material é escavado, carregado e basculado na boca da planta.
2. **Trommel / wash plant** lava com água (a vazão de entrada define o ritmo: ~20 L/s ≈ 25 m³/h; 50 L/s ≈ 62 m³/h; 100 L/s ≈ 124 m³/h — números da comunidade, o teto citado é 100 L/s).
3. **Sluice boxes (calhas)** capturam a fração pesada → você **desliga a planta, retira as esteiras/rifles e recolhe o concentrado num pallet**.
4. O pallet vai para a **mesa vibratória / cleanup table** (125 g por hora de jogo na mesa portátil; 250 g/h no **Gold Room** contêiner).
5. O ouro limpo vai para um **pote (gold jar)**, é **registrado/guardado** e só então vendido.

Equipamentos de processamento (catálogo, preços de comunidade em €): hopper feeder, esteira móvel, esteira rastreada (stacker), trommel móvel, Shaker Wash Plant fixa, **Rock Crusher** (britador: pedra/cascalho/terra em saídas separadas), **Material Factory** (compra/venda de material a granel).

### 3.6 Economia
- **Compra ou aluguel diário** de máquinas, com **manutenção/dia** por equipamento (ex.: aluguel da escavadeira inicial ≈ €12.600/dia).
- **Preço do ouro volátil**: painel com faixas de 7/30/90 dias, gráfico e **"demanda" que atualiza diariamente à meia-noite do jogo**; patch 0.1.3.5 adicionou **booms de preço mais frequentes e bônus por segurar ouro** (vender na alta é estratégia real).
- **Company Ledger** (livro-caixa) registra compras, vendas, horas e estatísticas de processamento (m³ lavado, ouro recuperado, eficiência em g/m³).
- **Modo criativo** (patch 0.1.2.1) com **US$ 50 milhões** iniciais, além de escolha de moeda **USD / EUR / GBP**.
- Venda de material indesejado no **Material Factory** (cascalho, pedra, areia, argila, lama, terra) — vira uma segunda fonte de renda.

### 3.7 Construção e infraestrutura (a grande virada do patch 0.1.4.7, "Road Building Update", 29/11/2026)
- **Estradas de cascalho** com espalhamento pelo basculante e acabamento com **motoniveladora** (lâmina dianteira + principal, nivelamento automático, alturas salvas, guia de corte/aterro, direção articulada "caranguejo").
- **Drenagem**: tubos de concreto e caixas de inspeção com fluxo por gravidade, ajuste de inclinação, enterrar/desenterrar.
- **Blocos de concreto**: muros, bunkers, fundações, encaixe em degraus em rampa.
- **Detonação de rochas** (bombas, contagem regressiva, detonador) + **britador**.
- **Acopladores rápidos, caçambas de pedra/nivelamento e tiltrotator** (inclinação lateral + rotação contínua) na escavadeira.
- **Nova pá carregadeira 960 com caçamba de 6,2 m³**.

### 3.8 Frota (dados de comunidade, catálogo do "dealership")
| Classe | Exemplos | Papel |
|---|---|---|
| Escavadeiras | EX-20C "Old Rusty" (inicial, ~1,1 m³), R926, CX250LR (braço longo), EC950E (94,8 t, 4,7 m³) | Cavar, carregar, levantar cargas |
| Carregadeiras | LW170 / WL-19, 960 (6,2 m³) | Carregar caminhão, movimentar pilha |
| Tratores de esteira | DZ-05 compacto, D6, D9 (U-blade) | Abrir acesso, nivelar, empurrar |
| Caminhões/tratores | picape 4×4, motorhome 4×4, MAZ 4×4 (8 m³), cavalo 6×4, caminhão militar 6×6, 8×8 | Transporte de material e de máquinas |
| Sonda | DR-64 | Prospecção |
| Apoio | caminhão de resgate com guincho, pranchas, gerador, bombas | Logística |

> A XYZ promete no Update 2 "mais veículos com capacidade casada à escala da operação" — ou seja, o catálogo vai crescer.

### 3.9 Tutorial / "modo história"
- A EA inclui **um modo história que funciona como tutorial guiado**, começando no **"Family Claim"** (concessão da família), com equipamento já posicionado: escavadeira Old Rusty, mesa de limpeza, trommel móvel, duas bombas, gerador, esteira.
- Objetivos ensinam a sequência completa: carregar o caminhão (5 m³), basquear, carregar a esteira, ligar trommel, recolher concentrado, rodar a mesa (**em velocidade de tempo 120× para não esperar**), engarrafar, registrar e vender.
- Há personagens/locais citados pela comunidade (Ray Keeler's pit, acampamento do viajante, uma segunda Old Rusty no vale) — indício de que o mapa tem "pontos de interesse" e conteúdo escondido, não só um areeiro genérico.

---

## 4. Multiplayer

- **Até 4 jogadores**, co-op on-line (e LAN segundo a FAQ oficial). Sessão compartilhada no **mesmo canteiro**, com sincronização de terreno, máquinas, acessórios, tubos e carga dos caminhões.
- Divisão natural de papéis: **operador de escavadeira / motorista de basculante / operador da planta e da água / apoio (estradas, resgate, nivelamento)**.
- O host manda o "mundo" (o save é baixado pelos convidados) — patches pedem que **todos estejam na mesma versão**.
- **A multijogador é a área mais instável**: já houve travamento ao entrar enquanto o host cavava, timeouts de sincronização, problemas com 3+ jogadores, desconexões ao sair do jogo, e "fantasmas" de equipamento. Melhorou muito entre 0.1.1 e 0.1.4.10, mas ainda é o ponto fraco.
- Não há PvP, nem servidores dedicados oficialmente documentados, nem crossplay com console (não existem versões de console).

---

## 5. Estado técnico, patches e problemas conhecidos

Cadência de atualizações (bem acima da média para um estúdio estreante):

| Data | Versão | Destaque |
|---|---|---|
| 22/10 | 0.1.0 | Lançamento em EA (pico ~1.000 jogadores simultâneos) |
| 23/10 | 0.1.1 | Hotfix de crash no boot, carregamento mais rápido |
| 25/10 | 0.1.2.1 | **Modo criativo**, moedas, joystick, correções de save |
| 30/10 | 0.1.3.1 | **+50% de FPS**, **mini-mapa** com jazidas e curvas de nível |
| 09/11 | 0.1.3.3 | **Water Pump Pro**, **solo ULTRA**, movimentação grátis até 25 m |
| 14/11 | 0.1.3.5 | **Suporte a volante/pedais**, **FSR 1**, física de solo melhor |
| 29/11 | **0.1.4.7** | **Road Building Update**: estradas, drenagem, concreto, detonação, britador, motoniveladora, tiltrotator, fábrica de material |
| 30/11 | 0.1.4.8 | Colisões de veículos, esteiras, rótulos de moega |
| 03/12 | 0.1.4.9 / 0.1.4.10 | Multiplayer, HDR, controles, escavação mais fluida |

Problemas recorrentes nas reviews e nos fóruns:
- **Performance** mesmo em GPU média (RTX 3050/3060/3070): queda de FPS em canteiros grandes, stutter ao cavar rocha detonada, regressões de otimização em alguns patches (há review de dezembro reclamando de queda de FPS após atualização).
- **Controles/joystick**: suporte excelente na escavadeira, historicamente fraco nas outras máquinas; mapeamentos compartilhados entre veículos.
- **Personagem a pé**: animação de corrida ruim, colisões estranhas, fácil se perder sem minimapa (antes de 0.1.3.1).
- **Multiplayer** (acima).
- **Qualidade "Early Access"**: meia colisão em alguns implementos, veículos que "grudam" ao encostar, árvores escorregadias na caçamba.
- **HDR** causava crash (corrigido em 0.1.4.10).
- **Steam Deck/Steam Frame**: a Valve ainda está avaliando o suporte; não é verificado.

---

## 6. Recepção

- **Steam:** ~1.450 análises, **79% positivas ("Praticamente positivo"/Mostly Positive)**; nos últimos 30 dias, **~86–87% positivas** — ou seja, o jogo **melhorou** a percepção depois do lançamento conturbado.
- No **dia 1** chegou a ~49% de aprovação (crashes, FPS, controles) — é a origem da fama de "mixed" que ainda aparece em alguns sites.
- **Estimativa de vendas** (Markan/Boxleiter, não oficial): 29 mil–146 mil cópias; receita líquida estimada entre US$ 256 mil e US$ 1,27 mi.
- **Top novos lançamentos de outubro/2026 (bronze)** na Steam; apareceu entre os mais vendidos na estreia (inclusive no Brasil).
- Mídia especializada (G2A News, Game Critix, Univers Simu, Funzine) trata como **"a resposta de mineração ao SnowRunner/RoadCraft"**, elogiando terreno deformável, água e cadeia produtiva, e alertando sobre performance e escopo de EA.

**O que os jogadores mais elogiam:**
1. Física de terra/escavação (inclusive por operadores de máquina reais).
2. Sistema de água (represar, alagar, romper barragem).
3. Liberdade de layout — "monte o canteiro como quiser".
4. Tutorial claro, controles de teclado bem pensados (R/F, Y/H para esteira/giro).
5. Estilo visual estilizado/diorama, que envelhece bem e roda em máquinas modestas... em tese.

**O que mais criticam:**
1. Performance/otimização e regressões de patch.
2. Bugs de colisão e de multiplayer.
3. Mapa "meio vazio" — sem NPCs, lojas físicas, placas; tudo via menu.
4. Curva de espera (limpeza de calha, mesa vibratória) — mitigada pelo tempo 120×.
5. Falta de suporte a joystick fora da escavadeira (em parte resolvido).

---

## 7. Roadmap oficial

**Update 1 (em progresso):** novo mapa/região com novas jazidas + novos objetivos de campanha.
**Update 2:** mais veículos (faixas de capacidade), novas plantas de lavagem e equipamentos de processamento, **controles mais profundos da planta**, balanceamento por feedback.
**Update 3 / lançamento final:** **suporte oficial a mods + tutoriais de modding**, **Map Studio** (esculpir terreno e criar canteiros próprios), melhorias de performance, correção de bugs que travam progressão.
Também prometidos: **clima (weather features)**.

---

## 8. Comparações honestas

| Jogo | O que compartilha | Onde Groundwork se diferencia |
|---|---|---|
| **Out of Ore / Gold Mining Simulator** | Ouro, máquinas, planta de lavagem | Terra e hidráulica mais convincentes; mundo aberto com prospecção livre; co-op de 4 |
| **Construction Simulator** | Operar máquinas e cumprir tarefas físicas | Sem "contratos": é sandbox de mineração, não de obras |
| **SnowRunner / RoadCraft** | Lama, tração, reboque, terreno hostil, co-op | Aqui você **pode remodelar o terreno** que te atrapalha |
| **Hydroneer** | Mineração + processamento com água | Escala industrial, máquinas reais em vez de automação de garimpo |
| **Farming Simulator** | Economia, aluguel/compra, ciclo de produção | Muito mais físico e bem menos "planilha" |

Resumo de um reviewer: *"fica bem no meio entre Out of Ore e Farming Simulator em complexidade, performance e realismo"*.

---

## 9. Cuidados e pegadinhas (importante no Brasil)

- **Não existe APK, versão mobile, PS5, Xbox ou Switch.** Sites oferecendo "Groundwork Simulator APK" são falsos — o jogo é só PC/Mac na Steam. Vários sites "wiki" que aparecem no Google são **SEO gerados automaticamente** (conteúdo repetido, coordenadas e números inventados); use com desconfiança.
- **Áudio só em inglês**; texto/legendas em PT-BR (tradução existe, qualidade não é consenso).
- **Early Access real**: o jogo está em 0.1.4.x. Se você odeia bug, espere o 1.0 (previsto para ~março–abril/2027, se os 3–6 meses se confirmarem).
- **Compra única, sem battle pass nem DLC paga** até agora; atualizações inclusas.
- Rodar em notebook com GPU de 4 GB provavelmente vai sofrer: o gargalo é CPU + física de solo.

---

## 10. Veredito por perfil

- **Fã de máquina pesada / operador de verdade:** compre agora. É o melhor "sentir o barro" do mercado, mesmo com bugs.
- **Fã de SnowRunner / RoadCraft:** vale, principalmente pelo co-op e pela água.
- **Quem quer progressão e história fortes:** espere o Update 1/2 — hoje o "story mode" é essencialmente tutorial.
- **Quem tem PC modesto:** espere otimizações ou pegue em promoção (já esteve −30%).
- **Quem joga sozinho e odeia esperar:** ok, mas use o tempo 120× e o modo criativo para testar layout.

---

## 11. Sobre o print que você enviou

- É um **Reel do Instagram** do criador brasileiro **@lorenzoofr** (legenda: "O que tu achou desse novo jogo?"), com **153 comentários, 509 compartilhamentos e 3.026 salvamentos** na captura.
- A arte mostra o logo **GROUNDWORK / SIMULATOR** em lettering branco desgastado sobre floresta de coníferas em estilo low-poly/pintado, e o selo **"Early Access Build – Work in Progress"** — sinal de que é uma **build de divulgação fornecida pelo estúdio** (conteúdo provavelmente patrocinado/aproximado pelo publisher).
- O overlay "SIMULATOR" em amarelo e o texto "jogos de simulação de mineração" são da interface de tradução do próprio Instagram.
- Ou seja: o vídeo mostra exatamente o que o jogo entrega — **garimpo de ouro com máquina pesada em floresta**, não um jogo de mineração subterrânea ou de fazenda.

---

## 12. Fontes consultadas

- Site oficial: groundworksimulator.com (página principal, FAQ, notícia "Introducing Groundwork Simulator", 25/09/2026)
- Steam: store.steampowered.com/app/5306540 (descrição, requisitos, idiomas, EA FAQ, preço BR R$ 83,99)
- Steam Community: notas oficiais 0.1.1 → 0.1.4.10 e reviews (positivas/negativas)
- SteamDB: app 5306540 (histórico de preço, tags, suporte a controle, Steam Frame)
- Markan.games: estimativa de vendas/receita e posição em rankings (07/12/2026)
- G2A News (22/10/2026): análise de lançamento e comparativos
- Game Critix: review
- Univers Simu (23/10/2026): dados de lançamento e "49% positivas no dia 1"
- Funzine (23/10/2026): cobertura e guia em português (preço R$ 83,99, LAN, PT-BR)
- PCGamingWiki, MobyGames, Gamepressure: ficha técnica, IA generativa, estúdio
- Wikis de comunidade (groundworksimulatorwiki.com, groundworksimulator.wiki, groundworksimulatorguide.wiki): catálogo de máquinas, preços, vazões, coordenadas — **dados não oficiais**

### Lacunas que não consegui fechar
- Nome oficial do mapa/região atual e sua área em km² (a XYZ só diz "um mapa jogável").
- Tamanho exato da equipe da XYZ STUDIO e país-sede (não divulgado; site sem página "about" aberta).
- Número oficial de jogadores simultâneos atual (pico citado por wiki de fãs: ~1.087; SteamDB não acessível em detalhe).
- Se o co-op é cross-platform entre Windows e macOS (a Steam lista os dois e o multiplayer, mas não confirma crossplay).
