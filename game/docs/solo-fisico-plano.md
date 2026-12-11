# Solo físico — o que já existe, o que falta e em que ordem fazer

Análise do sistema de terra do Garimpo Web feita **antes** de mexer em qualquer
coisa (regra 18.1–18.3 do briefing), comparando o pedido com o código que já
está no ar.

## 1. Como o solo funciona hoje

| Camada | Arquivo | O que faz |
|---|---|---|
| Terreno | `src/world/terrain.ts` | campo de altura 2.5D, 520 m / 340 segmentos (~1,53 m por célula). Cavar altera a altura **de forma permanente** e move massa: o volume sai da célula e vai para a caçamba ou para a pilha. Cada célula guarda também a camada de solo (topsoil). |
| Torrões | `src/fx/granular.ts` | corpos independentes: posição, velocidade, quaternion, velocidade angular, massa por volume (`1600 kg/m³`), atrito de Coulomb, restituição baixa, sono (`sleep`), compactação só sob esteira/pá. Passo fixo de **1/180 s**, até 4 subpassos por quadro. |
| Pilha empurrada | `src/fx/soilPile.ts` | grade local de ~0,12 m por célula deformada por perfil de talude: é a leira que a lâmina empurra. |
| Máquina | `src/machines/excavator.ts` | cinemática articulada (sem corpo rígido): juntas com curso e velocidade limitados, apoio no chão por amostragem de 4 pontos, estabilidade por centro de massa. |
| Clima | `src/world/weather.ts` | chuva, dia/noite, e o farol já reage. **Ainda não conversa com o solo.** |

## 2. Item por item do pedido

| Pedido | Situação |
|---|---|
| Torrões individuais com massa, gravidade, atrito, rotação, quique discreto, sono | **Pronto** (`granular.ts`) |
| Terra acompanhando a caçamba e caindo quando a movimentação é brusca | **Pronto** — a carga é dinâmica dentro da caçamba desde que o "slot fixo" foi trocado por física |
| Despejo pedaço por pedaço, formando monte irregular | **Pronto** — `release()` solta de 1 a 12 torrões por vez pela boca |
| Terreno deformável e persistente | **Pronto em 2.5D** (altura). Buraco persiste, mas **não existe cavidade** (não dá para fazer túnel/vala com parede vertical) |
| Escavar novamente o que já foi despejado | **Pronto** — o material depositado soma volume ao terreno e volta a ser escavável |
| Trator empurrando com resistência | **Parcial** — a pilha se desloca e há resistência, mas ela vem do modelo de tração, não do volume empurrado |
| Pá-carregadeira recolhendo o monte | **Parcial** — recolhe por volume da concha; o mesmo material é reaproveitado, mas não há colisão torrão↔concha |
| Tipos de solo (seco/úmido/barro/areia/cascalho) | **Falta** — há uma paleta de cor por torrão, sem propriedades físicas distintas |
| Chuva alterando o solo | **Falta** — clima e solo ainda são sistemas separados |
| Variedade de torrões | **Feito agora** (ver §3) |
| Terreno volumétrico (voxel/density field/marching cubes) | **Falta** — é a maior obra do pedido; plano em §4 |

## 3. Feito nesta etapa — variedade de torrões

Antes havia **um** formato de torrão repetido em todos os pedaços (esticado por
instância), o que dava o efeito "pedrinhas iguais". Agora são **cinco sólidos
diferentes**, cada um deformado com um ruído próprio (`torrao(i)` em
`granular.ts`): icosaedro facetado, dodecaedro, octaedro, caixa arredondada e
tetraedro. Cada torrão nasce com um deles, então a caçamba cheia mostra cinco
famílias de silhueta misturadas.

Custo: **5 draw calls** em vez de 1 (o resto continua igual — mesmo pool fixo,
mesmo InstancedMesh, mesmas contas de física). Verificado com teste headless:
`5 malhas, 12 vagas cada (cap 60), 5 geometrias distintas, 54 torrões
desenhados após encher e inclinar a caçamba`.

## 4. Próximas etapas (ordem recomendada)

### Etapa 2 — Tipos de solo e umidade (FEITA, PR #60)
- `SoloTipo` no terreno (seco, úmido, barro, areia, cascalho) com `mu`,
  `coesao`, `restituicao`, `tamanhoMedio` e `paleta`.
- O torrão herda o tipo da célula onde nasceu; o contato usa o `mu` dele.
- Umidade por célula (0..1) alimentada pela chuva, com histerese: molha em
  minutos, seca em dezenas de minutos. Afeta cor (mais escura), coesão (torrões
  grudam mais e rolam menos) e poeira (menos partículas).
- Efeito colateral desejado: tração das esteiras cai na lama — já existe um
  `grip` por máquina, basta multiplicar pela umidade.

### Etapa 3 — Caçamba como recipiente de verdade (FEITA, PR #61)
Feito: a carga é contida por **paredes planas** (caixa do leito, boca aberta) em
vez do elipsoide; a aceleração da caçamba é medida quadro a quadro e a terra
sente a inércia (arrancada, freada, giro); quem chega na face da boca cai
quando a boca está virada para baixo ou quando o tranco passa de ~6 m/s².
Medido no teste headless: parada segura a carga inteira, sacudida derruba
0,23 m³, inclinação derruba progressivamente (28 → 11 torrões).
Falta ainda: barro aderido na chapa e a colisão torrão↔concha da pá-carregadeira.

### Etapa 4 — Terreno volumétrico (grande, 3–4 etapas próprias)
Para vala com parede vertical, túnel e buraco embaixo de saliência, o campo de
altura não serve. Arquitetura recomendada:

1. `TerrainChunks`: o mapa dividido em chunks de 16 m; cada chunk guarda um
   campo de densidade em grid 0,5 m (32³ = 32.768 amostras por chunk, 1 byte
   cada → 32 KB) **só nos chunks já escavados**.
2. `TerrainMesher`: marching cubes por chunk, com a malha gerada sob demanda e
   cacheada; chunk intocado continua usando a malha 2.5D atual (que já é
   barata).
3. `TerrainCollision`: a colisão continua por **campo de altura** para as
   máquinas (rápido) e, dentro dos chunks escavados, por consulta ao campo de
   densidade — a máquina afunda onde o material foi removido.
4. `TerrainPersistence`: salvar apenas os chunks tocados (densidade em
   `Uint8Array` → RLE → base64) no save, junto com a semente do mundo.
5. Regra de ouro: **nada de material imaginário** — cada amostra removida vira
   torrão (ou volume somado a `soilPile`), e cada torrão compactado devolve
   volume ao chunk de onde caiu.

Isso é o que falta para "escavação volumétrica" de verdade. É o maior risco do
projeto: mexe em terreno, colisão, persistência e desempenho no mesmo passo —
por isso vem depois das etapas 2 e 3, que são independentes e já melhoram a
sensação de jogo.

### Etapa 5 — Desempenho e persistência (contínua)
Pool fixo (já existe), limite configurável de corpos ativos (já existe por
`cap`), atualização por proximidade (só torrões perto da câmera/máquinas),
LOD de torrão (esfera → caixa → nada a partir de X metros) e save do terreno
por chunks.

## 5. Sobre o Rapier

O pedido sugere Rapier. Minha recomendação técnica, com o código na mão:

- **Não trocar agora.** O solver atual é específico para terra: dorme em
  repouso, compacta só sob a esteira e funde torrões quando o monte estabiliza.
  Numa engine genérica isso viraria *contact islands* com centenas de corpos e
  o passo de 1/180 s deixaria de caber no orçamento de celular.
- **Quando vale a pena:** quando existirem corpos rígidos de verdade
  interagindo (pedras grandes, toras, um caminhão que a pá empurra). Aí dá para
  usar Rapier **só** para esses corpos, mantendo terreno e torrões como estão —
  a interface entre os dois já é por pontos de contato e alturas.

## 6. Testes do briefing × estado

| Teste | Estado |
|---|---|
| 1 Escavação com buraco persistente | passa (2.5D) |
| 2 Caçamba cheia acompanhando o braço | passa |
| 3 Movimentação brusca derrubando parte | passa |
| 4 Despejo individual formando pilha | passa |
| 5 Pá-carregadeira recolhendo o despejado | parcial (volume, sem colisão de concha) |
| 6 Trator empurrando e mudando a distribuição | parcial |
| 7 Persistência entre trocas de máquina | passa dentro da partida; **save em disco ainda não** |
| 8 Solos diferentes | falta (etapa 2) |
| 9 Chuva mudando o solo | falta (etapa 2) |
| 10 Desempenho em celular | passa hoje; medir de novo depois de cada etapa |

## 7. Decisões tomadas (respostas do usuário) e o que cada uma implica

| Pergunta | Resposta | Consequência técnica |
|---|---|---|
| Escopo do terreno volumétrico | **mapa inteiro em chunks** | 0,5 m em 520 m = 1040³ amostras. Guardar densidade só onde foi tocado (chunk alocado sob demanda, 1 byte/amostra + RLE). "Mapa inteiro" passa a ser uma promessa lógica: qualquer ponto pode ser escavado, a memória cresce só onde se cava. |
| Física dos torrões | **Rapier para os torrões** | Rapier entra como solver dos torrões; o solver próprio continua para o que ele faz melhor (dormir, compactar, fundir monte). |
| Colisor dos veículos | **malha completa por peça** | Em engine de corpos rígidos a malha só pode ser colisor estático. Tradução fiel: **cascas convexas geradas da própria malha** (convex hull / decomposição) — a silhueta que a terra sente é a do desenho. |
| Orçamento | **30 fps com ~4.000 torrões** | Medido: Rapier faz 4.000 corpos a ~34 ms/quadro, 2.000 a ~18 ms, 1.000 a ~9 ms (CPU de desktop, Node). Em celular, ~1.000 acordados já estoura o quadro. Solução: **4.000 torrões no mundo, poucos centenas acordados por vez** (quem dorme custa ~0). |
| Persistência | **automático no aparelho (IndexedDB)** | Salvar só chunks tocados, densidade 8 bits + RLE + base64, com teto de tamanho e versão do save. |
| Prioridade do "toque" | **empurrar objetos rígidos** | Pedras, toras e troncos como corpos Rapier; a pá empurra de verdade, com atrito e tombamento. É o caso em que o Rapier paga o seu custo. |

### Ordem de implementação revisada
1. **Base Rapier** (feita): `src/fx/fisica.ts` + `tools/bench-fisica.ts`. Mundo com passo fixo, colisor de altura do terreno, corpos convexos e peças cinemáticas de veículo.
2. **Torrões no Rapier** com pool e sono: 4.000 corpos, ativação por proximidade; medir de novo no celular.
3. **Veículo como compound de cascas convexas** geradas das malhas das peças (caçamba, braço, lâmina, concha, esteira) e presas a um corpo cinemático.
4. **Objetos rígidos** (pedra/tora) — a prioridade escolhida: caem, rolam, são empurrados.
5. **Terreno volumétrico** por chunks + marching cubes, com o campo de altura atual como camada barata por cima.
6. **IndexedDB** salvando chunks tocados.

### Etapa 4 — objetos rígidos (FEITA)
`src/fx/objetosRigidos.ts`: pedras (densidade 2600) e toras (700) como corpos Rapier com convex hull; caçamba, concha e **lâmina** (getter `ferramentaColisao` no dozer) como corpos cinemáticos com o hull da própria malha.

Medido com 46 objetos: 4 s depois só **17 acordados** (dormem por imobilidade medida; `setLinvel(..., true)` era o que os mantinha acordados); pá varrendo: **12 objetos empurrados, 10,07 m** o maior; **0,22 ms/quadro**.
Apoio no chão por campo de altura (o heightfield do Rapier não bateu com a grade). Próximo: torrões no Rapier com pool + ativação por proximidade.

### Etapa 5 — terreno volumétrico: primeiro chunk (FEITA, base)
`src/world/volume.ts`: `ChunkVolume` com campo de densidade (positivo = terra), `preencheDoTerreno()` a partir do campo de altura, `escavaEsfera()` e malha por **surface nets** (um vértice por célula com troca de sinal, quadrilátero por aresta cruzada — marching cubes sem as 256 tabelas).

Medido (chunk de 8 m, 32 células → 0,25 m, 140 KB de campo):
- preencher do terreno: 4 ms; malha de um chunk intacto: 6,9 ms (0 triângulos, porque o chunk inteiro é sólido — correto);
- escavar bola de 2,5 m: **65,1 m³ de ar** (esfera real 65,4), 2 ms; nova malha **21,5 ms → 3.384 triângulos**;
- **0 vértices dentro da bola escavada** — a cratera é oca (o campo de altura nunca conseguiria);
- **637 de 1.834 vértices com normal quase horizontal** — parede vertical de verdade.

Custo aberto: 21,5 ms para reconstruir um chunk é engasgo de quadro. Antes de ligar no jogo: reconstruir só o chunk tocado, cachear os vértices das células e reduzir a resolução onde não há superfície.

## 8. Decisões de fidelidade (segunda bateria) — o alvo é "perfeição"

| # | Pergunta | Resposta | Desenho |
|---|---|---|---|
| 1 | Física herdada do solo | **mistura de camadas** | torrão guarda a proporção das camadas que atravessou (areia/barro/cascalho) e a física dele é a média ponderada: `mu`, `restituicao`, `densidade`, coesão. Torrão de areia em cima de barro desmancha ao bater. |
| 2 | Esteira/roda | **afunda, patina, deixa rastro** | contato esteira↔chão e esteira↔torrão; afundamento por pressão (peso/área de sapata) e resistência por tipo de solo; rastro escrito no chunk volumétrico (a marca é geometria, não textura). |
| 3 | Colisor das máquinas | **sub-peças (dentes, sapatas)** | cada dente da caçamba, cada sapata da esteira, a chapa da lâmina e a borda da concha viram colisor convexo próprio, presos ao corpo cinemático da máquina. A terra entra entre os dentes. |
| 4 | Água e lama | **poça que enche e escorre** | campo de água por chunk: a chuva enche, a água escoa para o ponto mais baixo, satura o solo (aumenta umidade), e solo saturado perde atrito. Poça é volume, não pintura. |
| 5 | Sensação | **som + tato + câmera** | som por tipo de solo e por ação (rasgar, cair, esmagar), tremor curto no impacto, respingo de lama, háptica no celular. |
| 6 | Mundo | **mesmo mapa, muito mais denso** | 520 m continuam; densidade vem de detalhe, interação e save local, não de área maior. |

### Ordem de execução (cada etapa com teste medido)
1. **Torrão com mistura de camadas** — `granular.ts`/`poolTorroes` guardam a composição; física do corpo vem da mistura.
2. **Sub-peças de colisor** (dentes da caçamba, sapatas da esteira, fio da lâmina e da concha).
3. **Esteira com afundamento e rastro** — rastro escrito no `ChunkVolume`.
4. **Campo de água + lama** (saturação baixa atrito).
5. **Som, tato e câmera** por evento físico.
6. Reconstrução incremental de chunk (pré-requisito para ligar 3 e 4 em 60 fps).
