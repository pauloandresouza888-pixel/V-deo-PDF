# Projeto "Garimpo Web" — Briefing, análise da referência e bateria de perguntas

> Documento de pré-produção. Objetivo: definir, por escrito e em blocos, **o jogo que vamos construir juntos** — um simulador de mineração de ouro com máquinas pesadas, rodando **no navegador de celular**, com física de terra de verdade (estilo *Groundwork Simulator*).
> Status: **rodada 1 respondida** → protótipo 0 (terreno deformável) rodando. Aguardando Bloco 1.

## Decisões travadas — rodada 1

| # | Decisão | Escolha | Implicação |
|---|---|---|---|
| P0.2 | Escopo da v1 | **Ambicioso, em etapas** | Escavadeira, caminhão, pá, trator, sonda, lavagem, água e estradas — entregues por etapas, sem cortar pilares |
| P0.3 | Controles | **Híbrido + gamepad** | Analógicos virtuais + botões contextuais + suporte a controle Bluetooth |
| P0.5 | Física | **Simulador cru** (sem assistências por padrão) | Resistência hidráulica real, caçamba enche devagar, atoleiro de verdade. Assistências ficam escondidas em "Acessibilidade" |
| P0.7 | Bioma | **Floresta de coníferas** | Pinheiros instanciados, terra ocre, rio de vale — igual à referência |
| P0.4 | Câmera | **Alternável (3ª padrão)** | Botão troca cabine ↔ externa; o jogo lembra a preferência por máquina |
| P0.6 | Multiplayer | **Solo primeiro** | Arquitetura preparada para co-op (estado de terreno serializável), mas v1 single-player |
| — | Stack | three.js + TypeScript + Vite | Sem engine pesada; física própria |
| — | Protótipo 0 | **Entregue** | Terreno heightmap deformável, cavar com conservação de massa, floresta, água, céu, HUD touch |

## Decisões travadas — rodada 2

| # | Decisão | Escolha | Implicação |
|---|---|---|---|
| B1 | Tom | **Relaxante / documental** | Trilha calma, sem voz estridente, foco no som do motor e da terra. Missões escritas como diário de campo |
| B1 | Meta | **Sandbox com contratos** | Contratos gerados por tipo de trabalho (m³ movido, gramas entregues, estrada construída) + reputação |
| B2 | Mundo | **Mapa grande (4 km²+)** | ⚠️ exige streaming e simulação por proximidade (ver nota abaixo) |
| B2 | Tempo | **Ciclo dia/noite + clima** | Chuva enlameia, enche a lagoa, reduz tração. Ciclo afeta a limpeza do ouro (g/h) |
| B4 | Água | **Completa na v1** | Bomba na fonte → lagoa de retenção → bomba da planta; represar e romper |
| B10 | Próximo passo | **Protótipo 1: escavadeira** | Feito: hidráulica, caçamba, pilha, câmera dupla, controles híbridos |

> **Nota sobre o mapa de 4 km²:** é possível, mas o custo está em *simular* 4 km². Estratégia adotada:
> terreno completo leve (heightmap grosseiro) + **anéis de detalhe**: simulação fina (escavação, água, física) só num raio de ~250 m ao redor do jogador; fora disso, congelado. Streaming de vegetação e objetos por chunk. Assim o mapa é grande sem pesar no celular.

---

## Parte 0 — O que eu aprendi estudando a referência

### 0.1 A referência (Groundwork Simulator, XYZ STUDIO, EA 22/10/2026)
Loop: **sondar → abrir acesso → escavar → transportar → lavar → concentrar → vender → reinvestir**.
Pilares: terreno deformável permanente, hidráulica simulada, água com bombas/mangueiras/represamento, cadeia de lavagem (trommel → sluice → mesa vibratória), economia com preço do ouro volátil, co-op de 4.

### 0.2 Análise visual (a partir de screenshots oficiais e de gameplay)
- **Estilo:** low-poly estilizado / "diorama pintado". Superfícies **mate**, quase sem textura fotorrealista; a leitura vem de **silhueta + cor + iluminação suave**.
- **Paleta:** terrosos dessaturados (ocre, marrom queimado, verde-conífera escuro) contra céu azul claro com gradiente. O ouro é o único elemento saturado.
- **Máquinas:** modelos "chapados" (flat shading), com detalhes por geometria e não por textura — pintura gasta, ferrugem em blocos de cor.
- **Cenário:** floresta de coníferas em instâncias, chão com camadas de cor por tipo de solo (topsoil escuro, cascalho claro, argila), nuvens em sprites suaves, sem poluição visual.
- **Câmera:** alterna 1ª pessoa (cabine) e 3ª pessoa (atrás/sobre a máquina), com FOV generoso e "look-behind".
- **HUD:** minimalista, painéis em cartão com cantos arredondados, tipografia condensada; tudo acessível por um diário de campo (Gold Map, relatório, preços, concessionária, livro-caixa).
- **Áudio (inferido + relatos):** motor diesel em camadas (rotação), hidráulica, esteira, cascalho caindo, água corrente, ambiente de floresta com vento e pássaros.

**Conclusão para nós:** esse estilo não é só bonito — é **o mais adequado possível para celular**, porque elimina texturas pesadas, permite *vertex color* e ILM barata, e deixa o orçamento de GPU para o que importa: terreno e água.

### 0.3 O que torna a física dela boa (e o que vamos copiar)
1. **Cada caçamba muda o mundo.** Nada de "decal" de buraco: o heightmap é alterado de verdade.
2. **Resistência hidráulica.** Ângulo da caçamba + potência + tipo de solo + peso = velocidade de corte. Cavar errado = patinar/empacar.
3. **Terreno como consequência.** Rampa que você abre vira o caminho (ou o atoleiro) do caminhão.
4. **Água é sistema, não decoração.** Bomba, mangueira, lagoa, represa, transbordo.
5. **Cadeia produtiva fechada.** Nada de "minério mágico": o material escavado é o material lavado.

---

## Parte 1 — Realidade técnica: o que é possível no navegador de celular

| Sistema | Como vamos fazer | Custo |
|---|---|---|
| Render | **three.js (WebGL2)**, materiais toon/flat, *vertex colors*, sem PBR pesado. WebGPU só como upgrade futuro | Baixo/médio |
| Terreno deformável | **Heightmap em chunks** (ex.: 128×128 por chunk, 1 m/célula) + **grade de material** (tipo, profundidade, teor de ouro). Malha reconstruída só nos chunks tocados | Médio (CPU) |
| Escavação | **Brush volumétrico**: o volume da caçamba amostra as células, subtrai material, guarda "carga" (m³ + mix de solo). Despejar = somar altura + material | Médio |
| Máquinas | **Corpo rígido simplificado + rodas por raycast** no heightmap; braços/esteiras **cinemáticos com juntas hidráulicas** (limite de força/velocidade), não FEM | Médio |
| Água | **Grid 2D de nível d'água** (células de 2–4 m) com fluxo por diferença de altura + render translúcido. Represar/romper = editar altura | Baixo |
| Multidão/vegetação | **Instancing** de árvores/pedras com LOD e *billboard* no longe | Baixo |
| Física geral | Física própria leve (não Cannon/Rapier completo) para caber em 30 fps; Rapier/WASM apenas se necessário | Baixo |
| Save | **IndexedDB** com diff comprimido do heightmap | Baixo |

**Metas de performance (celular intermediário, ~2022, Android/iPhone):**
- 30 fps estáveis (60 em desktop), **< 150 draw calls**, **< 250 mil triângulos** visíveis.
- Orçamento de física: **≤ 6 ms/frame** para terreno + veículos.
- Carregar em **< 8 s** em 4G e **< 25 MB** de download inicial.

**O que NÃO vamos tentar (agora):** fluidos 3D realistas, destruição de malha arbitrária, multiplayer com 4 jogadores no dia 1, mods, mapa aberto gigante sem loading.

---

## Parte 2 — Arquitetura proposta (para você aprovar)

```
game/
  index.html            → shell, canvas, HUD DOM
  src/
    core/               → loop, input, save, config, áudio
    world/              → heightmap, materiais, chunks, água, vegetação
    machines/           → escavadeira, caminhão, pá, trator (rig + hidráulica)
    gameplay/           → escavação, carga, lavagem, economia, missões
    render/             → shaders toon, céu, pós-processamento barato
    ui/                 → HUD touch, diário, loja, mapa de ouro
  assets/               → modelos low-poly (glTF), sons (ogg), fontes
```

Stack: **TypeScript + Vite + three.js**, sem framework de UI (DOM puro + CSS). Build gera um pacote estático que roda em qualquer host (e já serve de preview aqui na Arena).

---

## Parte 3 — A bateria de perguntas

> Formato: cada pergunta tem opções e uma **recomendação minha (⭐)**. Você pode responder só com a letra, ou escrever a sua própria. Vamos por blocos: eu faço um bloco, você responde, eu fecho o documento daquela área e sigo.

### BLOCO 0 — Decisões críticas (estou perguntando agora, no chat, em cards)

**P0.1 — Nome do jogo.** Sugestões: **Paydirt** · **Garimpo** · **Terra Bruta** · **Goldworks** · outro (você escreve).
**P0.2 — Escopo da primeira versão jogável.** (A) MVP enxuto: 1 mapa, escavadeira + caminhão, cavar/transportar/vender. (B) Médio: + pá carregadeira, planta de lavagem e ouro. ⭐ (C) Ambicioso: + trator, construção (estradas/concreto), água represável — mas com prazo maior.
**P0.3 — Controles no celular.** (A) dois analógicos virtuais + botões. (B) toque contextual (arrastar para girar braço). ⭐ (C) híbrido: analógicos + atalhos contextuais + suporte a gamepad Bluetooth.
**P0.4 — Câmera.** (A) 3ª pessoa sempre. (B) 1ª pessoa/cabine sempre. ⭐ (C) alternável (cabine ↔ externa), com botão rápido.
**P0.5 — Nível de realismo da física.** (A) arcade divertido e responsivo. (B) simulador "cru" como a referência. ⭐ (C) simulador com assistências ligáveis (padrão: intermediário).
**P0.6 — Multiplayer.** ⭐ (A) solo primeiro, arquitetura preparada para co-op. (B) co-op 2–4 já na v1 (custo alto, risco alto).

### BLOCO 1 — Visão e fantasia
1.1 Qual é a fantasia central que o jogador deve sentir em 30 segundos? (poder de máquina / ganância do ouro / construção de império / relaxamento)
1.2 Tom: sério e "simulador" ou leve e bem-humorado?
1.3 Referências além de Groundwork que você quer no DNA? (SnowRunner, Farming Simulator, Hydroneer, Gold Mining Simulator, RoadCraft, Teardown…)
1.4 Idioma do jogo: PT-BR só, PT-BR + EN, ou 3+?
1.5 O jogo tem "história"/personagens ou é sandbox puro com missões soltas?

### BLOCO 2 — Mundo e mapa
2.1 Bioma: floresta de coníferas (como a referência), cerrado brasileiro, margem de rio amazônica, deserto/aluvião, ou "mina abandonada"?
2.2 Tamanho: 1 mapa de 1×1 km, 2×2 km, ou vários mapas pequenos com progressão?
2.3 Loading: mapa único contínuo (streaming) ou mapa fechado com tela de carregamento?
2.4 Tem ciclo dia/noite? Tem chuva (que enlameia e enche a lagoa)?
2.5 Tem NPCs/cidade/lojas físicas, ou tudo por menu (como a referência, que foi criticada por ser "vazio")?
2.6 Terreno inicial: tudo virgem (desmatar) ou já com estradas e clareiras?

### BLOCO 3 — Física de terra (o coração)
3.1 Modelo: heightmap 2.5D (rápido) vs. voxel/volumétrico (pesado, permite túnel e caverna). ⭐ heightmap com "camadas de material".
3.2 Escavação: por brush de volume (rápido, previsível) ou por colisão real da caçamba célula a célula (mais caro e mais "física")?
3.3 Solo com **camadas e tipos**: topsoil / cascalho / argila / rocha, cada um com dureza, ângulo de repouso, teor de ouro? ⭐ sim.
3.4 Compactação e marcas: pneu/esteira afundam, sulcos persistem, lama vira atoleiro? ⭐ sim (é o efeito "uau").
3.5 Deslizamento de talude: material acumulado escorrega se o ângulo passar do limite? ⭐ sim, versão simplificada.
3.6 Destruição de árvores (derrubar, empurrar, virar tora)? ⭐ sim, com corte por caçamba/lâmina.
3.7 Poeira, respingos e partículas de terra voando ao cavar/basculhar? ⭐ sim, barato e vende muito o efeito.
3.8 Áudio de terra: granel, pedra raspando, metal sob carga. (ver Bloco 8)

### BLOCO 4 — Água
4.1 Água é obrigatória na v1 ou só na v2? ⭐ v1 com versão simples (bomba + mangueira + lagoa).
4.2 Represar/romper barragem entra? (é o efeito mais elogiado da referência) ⭐ sim, se o Bloco 3 estiver estável.
4.3 Água alaga o canteiro e afoga a máquina? (risco real de perder equipamento) — sim/não.
4.4 Custo: água infinita ou precisa de outorga/limite por dia (mecânica de gestão)?

### BLOCO 5 — Máquinas e controles
5.1 Lista da v1: escavadeira, caminhão basculante, pá carregadeira, trator de esteira, sonda, caminhão-prancha. Quais entram primeiro?
5.2 Cada máquina tem **modo cabine com instrumentos reais** (manômetro, RPM, inclinação) ou HUD simplificado?
5.3 Padrão de controle hidráulico: **ISO** (padrão Brasil/EUA) ou **SAE**, com opção de trocar? ⭐ opção.
5.4 Assistências: auto-nivelamento da lâmina, limite de giro, "caçamba magnética" no toque? ⭐ ligáveis.
5.5 Dano/combustível/manutenção: máquina quebra, precisa abastecer, pneu fura? ⭐ combustível + desgaste, sem quebra catastrófica.
5.6 Trocar de máquina: você **anda a pé** até ela (imersivo, como a referência) ou **teletransporte por menu** (prático no celular)? ⭐ as duas, com atalho.

### BLOCO 6 — Processamento e construção
6.1 Cadeia de ouro da v1: trommel + calha + mesa vibratória, ou só "peneira + bacia" simplificada primeiro?
6.2 Minigame de limpeza da calha (retirar tapete, levar pallet) ou automático?
6.3 Construção: estradas de cascalho, drenagem, muros de bloco — entram na v1, v2 ou nunca?
6.4 Detonação de rocha e britador: entram?
6.5 "Placement" de equipamento: livre com colisão, ou em "slots" pré-definidos (bem mais barato e mais fácil no celular)?

### BLOCO 7 — Economia e progressão
7.1 Modelo: comprar máquinas com dinheiro do ouro (como a referência) ou **alugar** desde o início (risco de quebrar)?
7.2 Preço do ouro volátil com demanda diária? ⭐ sim, versão simples.
7.3 Contratos/missões (ex.: "entregue 500 m³ de cascalho") ou só economia livre?
7.4 Modo criativo com dinheiro infinito? ⭐ sim, é barato de fazer e ótimo para testar.
7.5 Meta final: "comprar a escavadeira gigante", "pagar a dívida da família", "extrair 100 kg de ouro"? Precisa de um final?

### BLOCO 8 — Arte, áudio e UI
8.1 Estilo: **low-poly estilizado** (⭐), "pintura a óleo 3D", ou realista (inviável no celular)?
8.2 Iluminação: sol fixo "golden hour", ciclo dia/noite, ou 3 presets?
8.3 Personagem a pé: existe avatar visível (3ª pessoa) ou só mãos/câmera?
8.4 HUD: minimalista (⭐) ou "painel de máquina" cheio de mostradores?
8.5 Áudio: música ambiente + motor detalhado (⭐) ou só SFX?
8.6 Nome/identidade visual: precisamos de logo, paleta e tipografia — quer que eu proponha 3 direções?

### BLOCO 9 — Multiplayer, save e plataforma
9.1 Multiplayer quando? (v2 / v3 / nunca) ⭐ v2.
9.2 Save: local (IndexedDB) + exportar arquivo? Ou conta na nuvem (exige backend)?
9.3 Orientação: retrato, paisagem (⭐, praticamente obrigatório para simulador), ou os dois?
9.4 Instalável como PWA (ícone na tela inicial, offline)? ⭐ sim.
9.5 Precisa funcionar em iPhone antigo (ex.: iPhone 11 / Android com 3 GB RAM)? Qual o piso?

### BLOCO 10 — Método de trabalho
10.1 Ritmo: entregas pequenas e jogáveis toda semana, ou blocos grandes?
10.2 Você quer **decidir tudo** ou prefere que eu traga 2–3 opções já recomendadas para cada ponto?
10.3 Quer que eu monte um protótipo de física de terra **antes** do GDD completo (recomendo: valida o risco maior primeiro)?

---

## Parte 4 — Como vamos trabalhar (proposta de etapas)

1. **Etapa 0 — Respostas do Bloco 0** (agora).
2. **Etapa 1 — Protótipo de física de terra** (§ sandbox): heightmap + caçamba que cava + caminhão que anda e bascula, com 3 solos. É o teste de risco: se isso for gostoso, o jogo existe.
3. **Etapa 2 — GDD completo** (documento único: sistemas, números, telas, economia, controles) já com as respostas dos Blocos 1–10.
4. **Etapa 3 — Vertical slice**: 1 mapa, 3 máquinas, lavagem de ouro, economia, HUD touch, áudio, save.
5. **Etapa 4 — Polimento + PWA + performance mobile real** (medir em aparelho, não só no desktop).
6. **Etapa 5 — Expansão** (mapa 2, construção, co-op).

Cada etapa termina com **build jogável no navegador** + lista de "o que ficou de fora".

---

## Parte 5 — Riscos (e como eu pretendo tratar)

| Risco | Mitigação |
|---|---|
| Física de terra custosa no celular | heightmap em chunks, resolução adaptativa, LOD, orçamento fixo de ms/frame |
| Controles touch frustrantes | protótipo de controle **antes** do conteúdo; botões grandes, gestos redundantes, gamepad opcional |
| Escopo explodir | cada bloco só entra se o anterior estiver divertido; lista explícita de cortes |
| "Mais um clone genérico" | três diferenciais próprios: água represável, marcas de esteira persistentes, e um "modo obra" de estradas |
| iOS Safari limita memória/WebGL | orçamento de 200 MB, texturas mínimas, teste em iPhone real cedo |

---

## Parte 6 — Decisões provisórias (atualizado após a rodada 1)

- Engine: **three.js + TypeScript + Vite**; física própria (sem engine pesada). ✅ confirmado
- Arte: **low-poly estilizado com vertex colors** — igual à referência em espírito, otimizado pra mobile. ✅
- Câmera: **alternável, 3ª pessoa por padrão**. ✅
- Mundo: **heightmap com camadas de solo**, floresta de coníferas, mapa único com carregamento em chunks. ✅
- Controles: **analógicos virtuais + botões contextuais + gamepad**. ✅
- Física: **simulador cru** — sem assistência por padrão. ✅
- Multiplayer: **v2**, arquitetura preparada. ✅

---

## Parte 7 — Protótipo 0 (já rodando)

Arquivos: `game/index.html`, `game/src/main.ts`, `game/src/world/terrain.ts`, `game/src/world/noise.ts`.

O que ele prova:
1. **Look**: céu em gradiente, luz quente rasante, coníferas instanciadas com variação de cor, terreno flat-shaded com vertex colors, névoa de distância.
2. **Terreno deformável**: toque/clique cava uma "concha" com borda arredondada e **devolve 58% do volume como pilha em volta** (conservação de massa) — o mesmo princípio da referência.
3. **Camada de solo**: ao remover o topsoil, a cor muda para terra exposta (base para "teor de ouro por camada").
4. **Orçamento**: ~1 malha de terreno (31 mil vértices), vegetação em 4 draw calls, sem texturas — cabe em celular.

O que ainda **não** existe (vem nos próximos protótipos): máquina, caçamba, física de veículo, água simulada, economia.

---

## Parte 8 — Protótipo 1 (escavadeira jogável)

Arquivos novos: `src/machines/excavator.ts`, `src/camera/cameraRig.ts`, `src/core/input.ts`; `terrain.ts` reescrito com `cut()` / `addMaterial()` e upload parcial para a GPU.

**O que já funciona**
- Escavadeira de esteira com **5 juntas**: esteira (frente/ré), giro da torre, braço (boom), lança (stick), caçamba.
- **Hidráulica com vazão limitada** (rad/s por junta) e **perda de velocidade com carga**; quando a ponta está enterrada, a vazão cai para 55% ("empaca").
- **Escavação real**: a ponta dos dentes remove volume do heightmap; o volume vai para a caçamba (capacidade 2,2 m³). Medido no teste: 2,20 m³ removidos = caçamba cheia.
- **Despejo**: com a caçamba virada, o material volta ao terreno como pilha (1,61 m³ depositados no teste).
- **Câmera alternável**: 3ª pessoa (padrão) e cabine; arrastar olha em volta, pinça dá zoom. Câmera da cabine herda o giro da torre.
- **Controles híbridos**: 2 analógicos virtuais + 4 botões (torre ⟲⟳, cavar/despejar) + teclado completo para testar no PC.
- **Custo**: 1 malha de terreno com upload só das linhas alteradas, vegetação instanciada, sem texturas.

**O que ficou de fora de propósito**: caminhão (próximo), água simulada, poeira/partículas, som, dano, economia.

**Próximo protótipo (2)**: caminhão basculante + carregamento da caçamba para o caminhão (detecção de carga dentro da caçamba), e aí a primeira cadeia completa "cavar → levar → bascular".


---

*Este documento é vivo: cada resposta sua fecha uma seção e sobe a versão.*

---

## Parte 9 — Diagnóstico do protótipo 1 (a partir do print do celular)

Print: rodando em navegador mobile, **60 fps**, retrato, HUD touch funcionando.

### O que já está bom
- 60 fps cravados no celular → há **orçamento de GPU/CPU sobrando** para sombra, partículas e mais detalhe.
- Leitura geral do estilo está certa: céu limpo, vale de coníferas, máquina amarela com bom contraste.
- HUD legível, analógicos com área de toque confortável.

### O que estava errado (e já foi corrigido nesta rodada)
1. **Enquadramento em retrato**: a câmera ficava longe/alta, a máquina virava um pontinho e sobrava paisagem.
   → `CameraRig` agora detecta retrato e aproxima 34%, abaixa o pivô e o alvo.
2. **Vale inteiro cor de areia**: a regra de cor pintava tudo abaixo de `água + 1,6 m` de "praia".
   → agora a areia é uma **faixa estreita junto à água** (smoothstep de 1,1 m) e o resto tem manchas de terra/cascalho.
3. **Máquina flutuando**: no celular as sombras dinâmicas ficam desligadas.
   → **sombra de contato (blob shadow)** desenhada no terreno, acompanhando posição e giro.
4. **Peso da escavação**: faltava feedback físico.
   → **tremor mínimo de câmera** enquanto os dentes cortam.
5. **Caçamba lia como "caixa"**: → laterais de aço, dentes maiores, material mais escuro.

### O que ainda está fraco (candidatos da próxima rodada)
| # | Problema | Correção possível | Custo |
|---|---|---|---|
| 1 | Sem som | motor sintetizado em WebAudio (sem arquivo), hidráulica, terra caindo | baixo |
| 2 | Escavação "seca" | partículas de poeira/terra, torrões caindo da caçamba | baixo |
| 3 | Sem marcas | esteira/pneu deformando e escurecendo o solo | baixo-médio |
| 4 | Modelo "caixote" | cilindros hidráulicos visíveis, corrimãos, adesivos, cabine com vidro real | médio |
| 5 | Floresta repetitiva | 3 espécies, escalas variadas, clareiras, nuvens, serra ao fundo | baixo-médio |
| 6 | Água chapada | margem molhada, espuma, leve ondulação no shader | baixo |
| 7 | Feedback de máquina | indicador de "empacado", RPM, inclinação | baixo |
| 8 | Retrato apertado | travar paisagem (com aviso "gire") ou layout dedicado | baixo |

---

## Parte 10 — Protótipo 2 (o que mudou nesta rodada)

Decisões aplicadas: **paisagem**, **som primeiro**, **3 presets de câmera**, **refinar modelo**, **floresta + atmosfera**, e o pedido de **mais física e mais realismo**.

### Física (mais fundo)
- **Camadas de solo com dureza**: topsoil (100%), cascalho (55%), argila (26%). Cavar fundo fica visivelmente mais lento — o HUD mostra a camada atual.
- **Talude / ângulo de repouso**: material solto escorrega acima de ~36° (uma passada de relaxação por frame, dentro da região suja).
- **Massa da carga**: caçamba cheia reduz velocidade da esteira e giro da torre em até 14%.
- **Derramamento**: girar rápido com caçamba acima de 55% joga material fora.
- **Vazão hidráulica** por junta, com perda por carga e "empacamento" ao cortar.
- Teste automatizado: 2,20 m³ cavados → 2,19 m³ despejados (massa conservada).

### Realismo do modelo
- Esteira com **sapatas instanciadas** (14 por lado, 1 draw call), rodas motrizes/tensor, anel de giro.
- **Cabine com pilar + vidro translúcido** (não é mais caixa fechada), teto, degraus, corrimão, farol, escape com ponteira.
- **Hastes hidráulicas** (cilindro + vareta) no braço, lança e caçamba.
- Contrapeso com faixa, capô do motor, caçamba com laterais e 4 dentes maiores.

### Áudio (100% sintetizado, sem arquivos)
- Diesel com duas oscilantes + LFO de "bater" + ruído filtrado; RPM acompanha acelerador, corte e carga.
- Chiado hidráulico proporcional ao movimento das juntas; ruído de terra ao cortar.
- Botão **Som/Mudo**; inicia no primeiro toque (política de autoplay).

### Câmera e HUD
- **3 presets** (perto / médio / longe) no botão "Vista" e tecla **V**; pinça ajusta o zoom dentro do preset.
- Em **retrato** o enquadramento aproxima 32% automaticamente.
- Aviso "**gire o celular**" com opção "jogar em pé".

### Ambiente
- **3 espécies** de árvore com escalas e cores variadas + clareiras (ruído de densidade).
- **Nuvens em sprites** com textura procedural.
- Céu mais saturado, névoa de distância ajustada.

---

## Parte 11 — Protótipo 3 (física completa + cabine + HUD técnico)

### Tração (física completa de esteira)
- **Esteiras independentes** esquerda/direita; o diferencial de velocidade gera o giro (skid steer real).
- **Aderência** depende de: tipo de solo (topsoil 1,0 · cascalho 0,92 · argila 0,62), proximidade da água (×0,5), inclinação e nível de atolamento.
- **Patinação** detectada comparando velocidade pedida × alcançada → gera `sink` (afundamento progressivo).
- **Sulco permanente**: a esteira abaixa o terreno (até 32 cm acumulados) com raio 0,62 m.
- **Atolado**: `sink > 0,8` e velocidade quase zero por 1,2 s → aviso "ATOLADO · DÊ RÉ"; dar ré reduz o afundamento (recuperação).
- A máquina afunda visualmente (`sink × 0,28 m`).

### Material na caçamba
- Mistura por camada (`mix[]`): o material carregado guarda **quanto veio de cada camada**.
- **Densidade** (1,6 / 2,05 / 1,9 t/m³) e **coesão** (0,6 / 0,32 / 0,85) calculadas da mistura.
- **Derramamento por inclinação**: caçamba abaixo de 0,18 rad começa a perder carga, proporcional a `1 − coesão` (argila quase não cai, cascalho cai fácil).
- **Derramamento por giro brusco** acima de 0,26 rad/s com carga > 50%.

### Máquina
- **Diesel** consumido por RPM + esforço; **horas de uso**; **condição** que degrada e reduz a vazão hidráulica (fator 0,75–1,0).
- `R` abastece (provisório, até existir posto/economia).

### Modelo
- **Hidráulica funcional**: 4 cilindros (2 do braço, 1 da lança, 1 da caçamba) que **esticam e recolhem de verdade**, calculados entre âncoras de hierarquias diferentes (barrel + vareta escalados por distância).
- **Cabine com interior**: banco, consoles, manoplas inclinadas, painel frontal e piso — a câmera de cabine agora senta no banco.

### HUD técnico
- Painel: **RPM, diesel, condição, inclinação** (barras + valor).
- Avisos: **ATOLADO**, **EMPAQUADO**, **DIESEL BAIXO**, **INCLINAÇÃO ALTA**.
- Linha de status: fps · camada de solo · km/h · carga da caçamba.

### Ainda não existe (próximas rodadas)
Guincho de resgate, posto de abastecimento, manutenção/oficina, caminhão, sonda, ouro, economia, ciclos de dia/noite e clima.

---

## Parte 12 — Protótipo 4 (textura de solo, terra voando e modelo mais detalhado)

### Textura do terreno (procedural, sem arquivos)
- **Textura de detalhe gerada em canvas** (grão de 12 mil pontos + 90 manchas de umidade), repetida a cada ~6,5 m no mundo, multiplicada pela cor de vértice.
- Resultado: o chão deixa de ser "plástico chapado" e ganha matéria — pedrisco, variação, sujeira — sem custo de download.
- UVs calculados uma única vez (a grade não muda), então não pesa no frame.

### Terra caindo (física visual)
- Novo sistema `fx/debris.ts`: **um InstancedMesh** de torrões (dodecaedros) com gravidade 15 m/s², rotação, quique no terreno e desaparecimento.
- Disparado por eventos reais da máquina: `events.cut` (ao cortar), `events.dump` (ao despejar) e `events.spill` (ao derramar por giro/inclinação).
- A caçamba cheia agora mostra um **monte de terra** (icosaedro escalado pela carga) em vez de uma caixa.

### Modelo
- Mangueiras hidráulicas correndo pelo braço e pela lança.
- Faixas de pintura no braço, porta de cabine com maçaneta, retrovisor e giroflex no teto.
- Caçamba com laterais, dentes e monte de material.

### Correção importante de jogabilidade
- O corte agora exige **intenção + ponta descendo**: se o operador levanta o braço, a caçamba para de cortar. Antes, subir com a caçamba enterrada continuava enchendo a caçamba e o jogador não conseguia sair do buraco.
- Teste: 5 s cavando → 1,20 m³; levantar 2,5 s → carga mantida; despejar 3 s → 1,17 m³ no chão.

---

## Parte 13 — Protótipo 5 (splat de solo, poeira e sombra dinâmica)

### Solo com três texturas (splat)
- Três texturas procedurais geradas em canvas: **grama** (2.600 riscos de tufo + grão), **terra** (4.200 pedriscos + 220 torrões) e **areia** (9.000 grãos + 300 brilhos).
- Cada vértice carrega um atributo `aMask` (pesos grama/terra/areia) calculado por **inclinação, proximidade da água e solo revolvido**.
- O material é um `MeshLambertMaterial` com `onBeforeCompile`: o fragment shader mistura as três texturas pelo `aMask` antes de multiplicar a cor de vértice. Ou seja: **mantém luz, sombra e névoa do three**, custando apenas 3 leituras de textura por fragmento.

### Poeira
- `fx/dust.ts`: `Points` com shader próprio (tamanho e alfa por partícula, 1 draw call).
- Dispara ao cavar (nuvem na ponta), ao despejar (baforada no chão) e na **esteira andando em solo seco**.
- Partículas sobem, desaceleram, crescem e desaparecem.

### Sombra dinâmica adaptativa
- Sombras reais ligadas por padrão (512 px no celular, 1024 no desktop), com a câmera de sombra **seguindo a máquina** (span de 42 m) para manter nitidez.
- **Degradação automática**: se o FPS ficar abaixo de 42 por 3 medições seguidas, o jogo desliga a sombra dinâmica sozinho e mantém a sombra de contato (blob).

### Ajuste
- Intensidade do grão calibrada (fator 1,3) para não estourar o brilho do terreno.

### Pendências escolhidas para a próxima rodada
- **Modelagem peça por peça** (chanfros, perfil de braço, caçamba curva) → depois esteira animada → depois sujeira/desgaste.
- **Pá carregadeira** como próxima máquina.
- Mapa de **1 km² bem feito** (sem streaming ainda).

---

## Parte 14 — Protótipo 6 (silhueta orgânica + grama 3D)

### Peças com silhueta orgânica (`machines/parts.ts`)
- **`taperedBox`**: caixa com seção variável — braço e lança agora afunilam (0,66×0,68 → 0,44×0,46) em vez de cano retangular.
- **`curvedBucket`**: caçamba gerada por perfil em "C" (5 pontos extrudados na largura), com costas reforçadas, **chapas laterais recortadas** (ExtrudeGeometry com forma) e 4 dentes. Substitui a caixa retangular.
- Peças prontas para reuso na pá carregadeira e no caminhão.

### Grama 3D com vento (`world/grass.ts`)
- Tufos em **billboard cruzado** (2 quads), textura de 7 folhas desenhada em canvas, `alphaTest` (sem transparência cara).
- **Vento no vertex shader**: deslocamento proporcional ao quadrado da altura, com fase por instância — cada tufo balança diferente.
- Colocados só onde a máscara de grama > 0,55, inclinação < 0,5 e acima da água: **2.600 tufos no celular / 5.200 no desktop, 1 draw call**.
- Cor por instância (variação de verde) multiplicada pela textura.

### Estado do mundo
- Terreno: 260 m × 260 m de altura variável (mapa "1 km² bem feito" entra na próxima rodada, com o dobro de resolução de detalhe).

### Próximo (decidido)
- **Pá carregadeira articulada de pneus**, com função inicial de **abrir acesso/limpar clareiras**, troca de máquina no jogo.

---

## Parte 15 — Protótipo 7 (pá carregadeira articulada + som de terra)

### Pá carregadeira (`machines/loader.ts`)
Máquina **diferente** da escavadeira, não é uma skin:
- **Direção por articulação central** (chassi dobra até 33°, modelo bicicleta: `yaw += v/L · tan(art)`), como as carregadeiras reais.
- **4 pneus** com tração, aro, cubo e giro visual proporcional à velocidade; dianteiros acompanham a metade articulada.
- Aderência por tipo de solo, umidade, inclinação e afundamento; **patinação** em solo ruim e **atolamento** com 1,2 s de velocidade ~0.
- **Sulco duplo** nos 4 pneus (raio 0,42 m), mais raso que o da escavadeira.
- **Braço de levante** (dois braços afunilados + travessa + cilindros) e **caçamba curva de 3,2 m³** com dentes.
- **Flutuação (float)**: com o braço todo baixo, a caçamba acompanha o terreno — raspa o chão como na vida real, em vez de boiar no ar.
- **Corte por empurrão**: a carga cresce com a velocidade de avanço (`0,30 · bite · dt`), não pela penetração — é assim que a pá enche.
- Peso da carga reduz aceleração e velocidade máxima; cavar freia a máquina.
- Diesel, horas, condição, rpm e intensidade hidráulica próprios.

### Troca de máquina
- Botão **TROCAR** no canto (ou tecla **M**): a câmera salta para a outra máquina sem atravessar o mapa, e um aviso mostra o nome e a capacidade.
- `CameraRig` agora aceita qualquer máquina (`MachineView`), então caminhão e trator entram sem mexer na câmera.

### Som de terra
- `audio.impact(power)`: impacto de terra caindo — ruído em band-pass descendente + "thump" senoidal grave (110 → 42 Hz).
- `audio.scrape(power)`: raspada metálica da caçamba (high-pass curto).
- Disparados por `machine.events.dump/cut` com limite de frequência.

### Validação (smoke)
- Pá: 6 s empurrando → **3,17 m³** carregados, despejo completo (3,16 m³), 0 NaN.
- Escavadeira segue funcionando após as novas peças (braço afunilado + caçamba curva).

---

## Parte 16 — Protótipo 8 (ciclo de dia/noite, chuva e faróis)

### Ciclo de tempo (`world/weather.ts`)
- **Dia completo = 15 min** (900 s). `time` 0 = meia-noite, 0,5 = meio-dia.
- Sol calculado pela elevação real (`-cos(t·2π)`), com **pôr do sol** (cores quentes entre 17h e 19h).
- Céu com três faixas (topo/meio/horizonte) interpoladas entre dia, crepúsculo e noite — 6 cores fixas, sem custo.
- Luz: sol direcional (2,2 → 0), **lua azulada** (0,45 à noite, sem sombra) e hemisférica (0,16 … 1,16).
- Névoa acompanha a cor do céu e **fecha com a chuva** (170…100 m de alcance).

### Chuva
- Nuvem de 700 gotas em `LineSegments` (1 draw call), recicladas em volta da máquina.
- Chega sozinha a cada 1–4 min e passa; intensidade sobe em 14 s e cai em 22 s.
- **Molha o solo**: `terrain.wetness` → aderência −40%, sulcos 80% mais fundos, atolamento muito mais fácil.
- Solo seca devagar (≈2 min), e a poeira some com o chão úmido.
- Som de chuva sintetizado (ruído em high-pass) com volume ligado à intensidade.

### Faróis
- Cada máquina tem um `SpotLight` de trabalho (cone de 35°, 60 m), ligado automaticamente
  **à noite e na chuva**. Intensidade 350 cd (escavadeira) / 320 cd (pá).
- Física segue valendo: farol não ilumina o buraco, então de noite o jogador precisa
  reposicionar a máquina — como na referência.

### HUD
- Relógio (`08:24`), estado do tempo (`claro` / `chuva` / `noite`) e FPS na mesma linha.

### Próximo (decidido)
- **Mapa de 1 km²** bem feito: terreno em blocos (chunks) com LOD — núcleo fino de 260 m
  com 176 segmentos + anéis externos mais grosseiros, para caber no celular.

---

## Parte 17 — Protótipo 9 (mundo de 1,3 km, acampamento, pedreira e lago)

### Terreno em dois níveis (LOD sem streaming)
- **Miolo fino**: 520 m × 520 m com **341×341 vértices** (célula de 1,53 m) — é onde tudo é deformável (0,27 km² jogáveis, 4× o protótipo anterior).
- **Anel externo** (`world/skirt.ts`): 4 faixas + 4 cantos que continuam o miolo até **±660 m (1,32 km de diâmetro ≈ 1,7 km²)**, com 12 fileiras de espaçamento crescente → **30.888 triângulos** no total.
- A primeira fileira do anel copia **exatamente** altura e cor da borda do miolo (mesma função analítica de altura), então não existe emenda nem degrau.
- Montanhas distantes comprimidas por `soften()` para não virarem parede de 280 m.
- Custo de construção: miolo 141 ms + anel 136 ms + cenário 217 ms (uma vez, no carregamento).

### Pontos de interesse
| Local | Como é feito | Para quê |
|---|---|---|
| **Acampamento** | pátio achatado (raio 24 m) + cascalho, oficina de madeira, tanque de diesel com bomba, caixotes e barril | base do jogador; futuro posto de abastecimento |
| **Pedreira** | bacia de 30 m de raio e 9 m de profundidade, solo de cascalho (índice 0,12), 46 pedras instanciadas | cascalho e produção em escala |
| **Lago raso** | bacia de 24 m com fundo a **0,7 m abaixo da linha d'água** | atravessar devagar; atola se parar |
| **Praia do rio** | já existia: areia na faixa da água | ponto de areia |

### Outros ajustes
- Câmera com `far` de 2600 e céu de raio 1700 para o mundo novo.
- Nuvens mais altas e afastadas; floresta de **800 (celular) / 1.700 (desktop)** árvores espalhadas nos 520 m.
- Grama e árvores respeitam o pátio do acampamento (raio 26/30 m).
- Resolução de renderização no celular reduzida para 1,5× (a textura tripla pesa no preenchimento de tela).

### Fila
- Posto de diesel funcional + guincho de resgate (pendentes da rodada 5) → próxima máquina/conteúdo.

---

## Parte 18 — Protótipo 10 (posto de diesel e guincho de resgate)

### Posto de diesel
- O tanque do acampamento (cilindro + bomba vermelha) agora é **funcional**.
- A tecla **R** só abastece a até 9 m do tanque; longe dele o jogo avisa onde fica o posto.
- Abastecimento **gradual** (~3,6 s do tanque vazio ao cheio) em vez de encher de uma vez.
- HUD mostra `POSTO DE DIESEL · R ABASTECE` quando a máquina está na área e `ABASTECENDO…` durante o serviço.
- Acaba o "R mágico": agora o diesel é um recurso de deslocamento.

### Guincho de resgate
- **Âncoras**: troncos de árvores grandes (até 220 pontos espalhados na floresta) + 2 estacas de aço no acampamento.
- **G** (ou botão GUINCHO): prende no ponto mais próximo dentro de 34 m; aperta de novo para soltar.
- Enquanto preso, o cabo puxa a máquina a ~1,6 m/s na direção da âncora, **reduz o afundamento**
  (`sink −0,55/s`) e levanta poeira — é a saída do atoleiro sem precisar de ré.
- Cabo desenhado como linha entre o teto da máquina e a âncora, atualizado por frame.
- HUD: `ATOLADO · RÉ OU GUINCHO (G)` e `GUINCHO PRESO · PUXANDO`.
- Se não houver âncora perto: `SEM ÂNCORA A 34 m`.

### Fila
- **Trator de esteira** (escolhido como próximo conteúdo): lâmina empurrando terra em vez de caçamba.
  A base já está pronta — `parts.ts` (caixas afuniladas, chapas), interface `MachineView` da câmera,
  `setLights()`, troca de máquina por botão e física de esteira compartilhada.

---

## Parte 19 — Modelos de verdade (kit de modelagem + renderizador de teste)

### Bugs encontrados e corrigidos
| Bug | Causa | Correção |
|---|---|---|
| **Caçamba deslocada para o lado** (flutuando ao lado da máquina) | `bucketShell` girava a extrusão para −X e centralizava com o sinal errado → a caçamba ficava 1,2–2,4 m fora do eixo | `geo.translate(width/2, 0, 0)` |
| **Cilindros hidráulicos como um poste na origem** | eram posicionados só no primeiro `update()`; qualquer render antes disso mostrava tudo no (0,0,0) | `updateCylinders()` no fim do `buildModel()` |
| **Escavadeira nascia com a caçamba enterrada 1,4 m** | bisseção da pose inicial com o sentido invertido | calibração por **grade** (boom × stick) escolhendo a pose com a ponta a ~0,1 m do chão a ~4,6 m |
| **Pá não carregava nada** | o guarda `rising` (ponta subindo) bloqueava o corte a cada ondulação do terreno | intenção agora vem do comando (levantar = `arm.y < −0,25`) |
| **Caçamba "boiando" e afundando 1 m** na pá | follow-ground empurrava o braço sem servo | servo proporcional (desce se >5 cm, sobe se < −18 cm) |

### Kit de modelagem (`machines/parts.ts`, reescrito)
- `chamferBox` — caixa com cantos e arestas chanfrados (nada de paralelepípedo cru).
- `extrudedProfile` — perfil lateral extrudado: lança e braço com "barriga" de máquina real.
- `bucketShell` — caçamba aberta: chapa curva (fundo + costas), duas chapas laterais, lábio, borda de corte, dentes, orelhas de engate e reforço do calcanhar.
- `trackBelt` — **esteira contínua** de 34 sapatas instanciadas percorrendo um circuito tipo estádio; anima com a velocidade de cada esteira (esquerda/direita independentes).
- `wheelAssembly` — pneu com banda de rodagem instanciada, aro e cubo.
- `operatorCab` — piso, teto com beira, 4 montantes, 4 vidros, banco, encosto, dois manches com manopla, painel e pedais.
- `HydraulicCylinder` — cilindro que estica/encolhe entre dois pontos reais (haste cromada).
- `tube` — mangueiras e corrimãos como tubo ao longo de uma curva.

### Máquinas
- **Escavadeira (98 peças)**: trem de rodagem com esteiras contínuas, rodas-guia, roletes e protetores; chassi + coroa de giro; casa com contrapeso chanfrado, capô gradeado, escapamento, filtro de ar, corrimão tubular, degraus; cabine completa; lança com pino e patins; braço; caçamba de 1,38 m; 3 pares de cilindros + mangueiras.
- **Pá carregadeira (85 peças)**: traseira com capô, contrapeso, para-lamas, tanque, degraus, pino de articulação; frente com cabine, torres, para-lamas; dois braços perfilados com pinos, balancim, cilindros de inclinação e mangueiras; caçamba de 2,45 m; 4 rodas com banda de rodagem.

### Ferramenta nova: renderizador de conferência
- `tools/render-model.ts` — rasterizador por software (sem WebGL) que desenha as máquinas em PNG com z-buffer e luz direcional, incluindo **close-up da caçamba**. É assim que consigo **ver o modelo** e corrigir antes de você abrir o jogo.
- Imagens geradas: `tools/excavator.png`, `tools/excavator-side.png`, `tools/ex-bucket.png`, `tools/loader.png`, `tools/loader-side.png`, `tools/ld-bucket.png`.

### Validação
- Ciclo completo nas duas máquinas: cavar → carregar → levantar → despejar (material volta ao chão, 0 NaN).
- Escavadeira 1,84 m³ removidos; pá 4,74 m³ removidos.

---

## Parte 20 — Detalhe máximo: escavadeira refeita e pá nivelada

### O que mudou na escavadeira (foco do pedido)
| Área | Antes | Agora |
|---|---|---|
| Peças / triângulos | 98 / 5 330 | **202 / 13 576** |
| Trem de rodagem | esteira + 2 rodas | esteira com **sapata + garra em material próprio**, quadro, roda-guia e motriz com flange e **coroa de 6 parafusos**, motor de tração, protetor sobre a esteira, limpador |
| Chassi | caixa | carbody chanfrado, vigas laterais, **coroa de giro com 16 parafusos** |
| Casa | caixa + capô | deck com tampa, contrapeso chanfrado com saia e 3 nervuras, engate de reboque, capô com **grades laterais e traseira** (`louverPanel`), escapamento com escudo térmico, filtro de ar tipo ciclone com mangueira, tanque hidráulico com visor, bocal de diesel, **painel de acesso com dobradiças e fecho**, adesivo de identificação, faixa escura, para-choque com olhais |
| Acesso | — | passarela **antiderrapante** (`treadPlate`), 3 degraus com trilhos, corrimão de 3 montantes |
| Cabine | caixa + vidros | moldura de porta, vidro de porta, soleira, maçaneta, 2 dobradiças, alça, limpador, retrovisor com braço, giroflex, **2 faróis de trabalho** e antena |
| Lança | perfil + pino | perfil com barriga mais funda, **orelhas de pino com 6 parafusos cada**, tubo de reforço, chapas de reforço, 2 mangueiras com 3 abraçadeiras, adesivo, farol, orelha do cilindro |
| Braço | perfil | perfil com orelha do cilindro, pino com **coroa de 8 parafusos**, mangueira |
| Caçamba | concha simples | **laterais maciças**, lábio + 3 nervuras, borda de corte, 6 adaptadores + 6 dentes afunilados, cortadores laterais, 4 chapas de desgaste, orelhas de engate e pino do tirante |
| Hidráulica | 4 cilindros finos | 4 cilindros com **barril pintado na cor da máquina** e haste cromada, ancorados em sapatas reais |

### O que mudou na pá (nivelada com a escavadeira)
- Pneus maiores (**r 0,75 m**), chassi mais alto, bitola 2,24 m — proporção de pá de 3,2 m³.
- **Cabine passou para o quadro traseiro** (não gira mais junto com a articulação) e cresceu (1,16 × 1,62 × 1,66 m), com moldura de porta, vidro, maçaneta, dobradiças, limpador, retrovisor, giroflex e 2 faróis.
- Traseira: capô arredondado com grades, contrapeso chanfrado com nervuras e engate, escapamento com escudo, filtro de ar, para-lamas com abas de barro, tanque com degraus antiderrapantes, corrimão.
- Frente: quadro com eixo, tampa do tanque hidráulico, torres perfiladas com pinos parafusados, travessa, para-lamas com degrau.
- Braços mais altos (viga de verdade), balancim com pino, tirantes, mangueiras presas na face externa com abraçadeiras.
- **4 cilindros de levante + 2 de inclinação + 2 de direção** agora dinâmicos (seguem o movimento real).
- `calibrateBucket()`: a caçamba nasce **apoiada no chão** (ponta a 0,07 m, 4,3 m à frente) em vez de enterrada.

### Peças / triângulos
- Escavadeira: **202 peças / 13 576 triângulos**.
- Pá: **173 peças / 8 878 triângulos**.

### Validação
- `npx tsc --noEmit` limpo; `npx vite build` OK (**674,35 kB**, 174,35 kB gzip).
- Ciclo: escavadeira **2,26 m³** removidos e 100 % de carga; pá dirige a 1,15 m/s, articula ±0,58 rad, 0 NaN.
- Imagens refeitas por `tools/render-model.ts` (6 PNGs em `tools/`).

---

## Parte 21 — Visual e terra no estilo Dirt Town

Referência do usuário: reel `#dirttown` (Dirt Town). O que a referência mostra e o que foi feito:

| Referência (Dirt Town) | Antes no jogo | Agora |
|---|---|---|
| Chão **irregular**, com lombadas e bancadas | relevo liso, só colinas grandes | `baseHeight` ganhou **lombadas (ridged), irregularidade fina (chop) e micro-grão (grit)** + **terraços suaves** (18 % de quantização em degraus de 1,35 m) |
| Parede de corte **quase vertical**, fundo plano | cratera em tigela (parede a 38°) | `cut()` com fundo plano e parede íngreme (`smoothstep(t, 0.04, 0.26)`) e **borda roída** por célula; limite de desmoronamento de 0,78 → **2,1 células** (paredes de até ~65°) |
| Cortes mostram **camadas** (creme → argila vermelha) | tudo virava "pedra cinza" | cor e splat por profundidade escavada: **terra → areia creme (1 m) → argila vermelha (2,5 m+)**, em degradê (sem listras) |
| Pilha despejada é **creme e irregular** | pilha saía cinza (slope virava rocha) | altura acima do original agora é "pilha": cor de areia com manchas; `addMaterial` com peso irregular (`lump`) |
| **Torrões** caindo da caçamba | partículas pequenas | torrões ~2× maiores, cor por solo (creme na areia), mais por evento, 260 no pool |
| **Pedras** no chão | só na pedreira | +**420 pedras** espalhadas pelo mapa (escala/rotação/variação de cor) e +**260 torrões** em volta do acampamento e da pedreira |
| Grama densa | 5.200 tufos, fixos no lugar | **7.800 tufos** (3.400 no celular) e **grama reativa**: desce com o terreno e desaparece onde o chão foi comido (`refreshAround`) |
| Paleta saturada, cartoon | tons oliva/apagados | paleta nova: grama `#87bc45`, areia `#e7d7a7`, argila `#985330`, pedra `#9b8f79` |

### Ferramenta nova: render de cena
- `tools/render-scene.ts` — rasteriza **terreno deformado + máquina + pedras** (com conversão linear→sRGB, igual ao three). Saídas: `tools/scene.png` e `tools/scene-low.png`.
- Foi assim que conferi a parede de corte, as camadas e a pilha sem abrir o navegador.

### Custo
- 2 draw calls novas (pedras, torrões) e grama +50 % de instâncias; nada de geometria nova por frame.
- `refreshAround` da grama roda a cada 0,45 s (varredura barata de instâncias).

---

## Parte 22 — Passe "arcade" nas máquinas (e bugs vistos no print do celular)

O print mostrou o jogo rodando (58 fps, chuva) e revelou três coisas que não estavam boas: a nuvem saía como **chuvisco colorido**, o farol fazia uma **poça de luz dura** no chão de dia, e o rótulo do HUD aparecia "INCLINAÇÃ00°".

### Bugs corrigidos
| Bug | Causa | Correção |
|---|---|---|
| Nuvem = ruído colorido | `CanvasTexture` de sprite falhando no mobile | nuvens agora são **blocos low-poly** (InstancedMesh de icosaedros achatados, sem textura) |
| Poça de luz dura no chão durante o dia | `setLights(isNight \|\| raining)` ligava o farol a 320 cd na chuva | `setLights(night, rain)`: noite 350 cd, chuva **60 cd** (só um brilho), dia 0 |
| "INCLINAÇÃ00°" no HUD | coluna do rótulo com 58 px e "INCLINAÇÃO" maior que isso | coluna com 78 px |

### Máquinas mais arcade
- **Pintura nova**: amarelo vivo `#f0b016` (escavadeira) e laranja `#e2601f` (pá), sombra `paintDark` correspondente, **grafite** para peças escuras e **creme** para a faixa (livery).
- **Vidros** mais claros (azul `#3a6a86`, opacidade 0,64) — antes o cockpit virava um bloco preto.
- **Livery creme** nos costados + **teto da cabine creme** + **faixa de perigo amarelo/preto** no contrapeso das duas máquinas.
- **Caçamba pintada na cor da máquina** (antes as laterais eram aço cru e a caçamba parecia sucata): `bucketShell` agora aceita material dos dentes e usa a pintura nas chapas laterais, com chapa de desgaste em aço por fora.
- **Dentes de verdade**: base larga + ponta fina (`taperedBox` 0,19 × 0,17 → 0,045 × 0,035), com adaptador soldado.
- **Arcade parrudo**: esteira 0,52 → **0,58** de largura e raio 0,36 → **0,40**, lança 0,70 → **0,80 m** de largura, braço 0,54 → **0,60**, cilindros mais grossos (0,17 / 0,15 / 0,12), parafusos das rodas em aço claro (aparecem de longe).
- **Detalhes novos**: farol redondo no braço, adesivo escuro maior na lança, abas de barro atrás das rodas-guia, caixa de ferramentas, corrimãos, giroflex, retrovisor, antena.

### Números
- Escavadeira: **217 peças / 13.856 triângulos**.
- Pá: **185 peças / 9.086 triângulos**.
- Build: **675,96 kB** (175,43 gzip).

---

## Parte 23 — Decisões do usuário + passe de hidráulica

### Decisões (questionário com modelos renderizados)
| Pergunta | Resposta |
|---|---|
| Estilo base | **A — Clássico industrial** (amarelo + grafite, limpo) |
| Onde detalhar primeiro | **Hidráulica e mangueiras** |
| Proporção | **Realista** |
| Próximo passo | **Nivelar a pá no mesmo estilo** |

As opções foram mostradas em imagens: `tools/variantes-escavadeira.png` (4 estilos) e `tools/detalhes-escavadeira.png` (close-ups de cabine, hidráulica, caçamba e esteira).

### Hidráulica refeita (`HydraulicCylinder` em `parts.ts`)
Antes: dois cilindros lisos entre dois pontos. Agora cada cilindro tem **6 peças**:
- **barril** pintado na cor da máquina;
- **tampa** na ponta do barril (diâmetro 14 % maior);
- **gaxeta** escura onde a haste sai;
- **haste cromada**;
- **dois olhais de pino** (cilindro transversal), um na base e um na ponta — é isso que faz o cilindro "estar preso" na máquina.

O barril ocupa 62 % do vão e a haste sai dele: o curso muda com o movimento real do braço/lança.

### Mangueiras (escavadeira)
- **3 linhas** correndo a lança inteira (antes 2), com 4 **presilhas** e parafusos.
- **Barriga de mangueira** no pé da lança, onde elas dobram (`tube` com o laço descendo e voltando).
- **Central hidráulica** no deck: bloco de válvulas, 6 engates rápidos e filtro de retorno em cima da casa.
- **2 mangueiras** ao longo do braço com presilhas e laço no pino do braço.

### Mangueiras (pá carregadeira)
- 2 linhas em **cada braço** (face externa), 3 presilhas com parafuso por lado e **laço no pino** do braço, ligando o quadro ao braço.

### Estilo
- Escavadeira mantém o **A** (amarelo `#f0b016`, grafite, livery creame).
- Pá mantém o laranja `#e2601f` da frota (mesma linguagem: grafite, livery, caçamba pintada, cilindros com olhais) — assim as duas máquinas não se confundem na troca.

### Validação
- `tsc` limpo, **build 677,44 kB**, escavadeira 16.656 triângulos em close-up, 0 peça solta nos renders (`tools/excavator.png`, `ex-side.png`, `detalhes-escavadeira.png`).

---

## Parte 24 — Terra granular com física própria (`src/fx/granular.ts`)

**Problema do print:** a carga da caçamba era **uma única gema** (`IcosahedronGeometry(0.56, 0)`) — 20 faces, cor chapada. Parecia pedra, não terra.

**Agora:** cada torrão é um corpo independente, num único `InstancedMesh` (1 draw call).

| Item | Como funciona |
|---|---|
| Enchimento | 6 camadas de vagas dentro da caçamba (enche de baixo para cima), 150 torrões por caçamba no PC |
| Torrão | icosaedro deformado por hash de posição (`lumpy`), escala não-uniforme, cor de solo com variação |
| Preso | segue a matriz da caçamba com micro-assentamento (`lerp` 18/s) |
| Solto | gravidade 19,5 m/s², giro próprio, quique (restituição 0,24), atrito (0,52), assenta após 0,16 s parado |
| Assentado | vira monte no chão, some em 9 s e a terra já foi somada ao terreno (`addMaterial`, orçamento de 3/frame) |
| Despejo | `release()` solta torrões na boca da caçamba com a velocidade da máquina |
| Escavação | `burst()` joga 3 torrões no dente a cada 70 ms |
| Reciclagem | pool fixo: 420 no PC, 220 no celular; se lotar, recicla o monte mais velho |

**Custo medido** (simulação headless, 400 frames): **0,35 ms/frame** de média, pior caso 7,3 ms (primeiro frame), 0 NaN, 150 presos + 222 assentados.

**Validação visual:** `tools/render-load.ts` monta a caçamba cheia (`tools/granular-cheia.png`) e o despejo (`tools/granular-caindo.png`) — o `collect()` do renderizador passou a ler `instanceColor` e `instanceMatrix`.

Build: **684,46 kB** (gzip 178,12).

---

## Parte 25 — Respostas do questionário + caçamba nova + gráficos no alto

### Respostas
| Pergunta | Resposta |
|---|---|
| Física da terra | **Torrões + monte** (nível atual, leve) |
| Qualidade gráfica | **Alto fixo** (sem rebaixar no celular) |
| O que incomoda no modelo | **A caçamba** |
| Prioridade | **Física da terra** (já entregue na Parte 24) |
| Celular | Aceita **40 fps** por mais efeito |

### Gráficos no alto (celular incluído)
| Item | Antes (celular) | Agora |
|---|---|---|
| Antialias | desligado | **ligado** nos dois |
| Sombras | desligadas | **ligadas** (1536 celular / 2048 PC) |
| Pixel ratio | 1,5 | **1,75 / 2,0** |
| Torrões | 220 (92/caçamba) | **300 (130)** / **460 (160)** |
| Grama | 3.400 | **6.500** / 8.200 |
| Árvores | 800 | **1.500** / 1.900 |

A degradação automática continua como rede de segurança (sombra é a primeira a cair se o fps despenar).

### Caçamba refeita (`bucketShell`)
Problemas do modelo antigo: chapa de "lábio" solta flutuando sobre a boca, nervuras flutuando, borda de corte escondida atrás do lábio amarelo e dentes com pastilha solta.

Agora a caçamba tem:
1. **chapa curva** do fundo (dupla face, é ela que segura a terra);
2. **bochechas maciças** com chapa de desgaste colada na face externa e **flange em U** na boca;
3. **viga de torção** no topo traseiro (onde soldam as orelhas do pino);
4. **3 nervuras** no dorso acompanhando a curva;
5. **borda de corte** única e biselada na frente do fundo, avançando além da chapa;
6. **5 dentes** = adaptador soldado + dente afunilado com ponta viva, saindo da borda;
7. **cantoneiras** nos cantos e **calcanhar** reforçado;
8. orelhas com pinos e orelha do tirante.

Fora da caçamba, sumiram as 2 chapas de canto e as 4 pastilhas de desgaste soltas da escavadeira (eram elas que pareciam "lascas flutuando").

Build: **684,65 kB** (gzip 178,23).

---

## Parte 26 — Máquina de 20 t: proporções, cabine e física pesada

### Respostas do usuário
| Pergunta | Resposta |
|---|---|
| Proporções | **20 t de verdade** |
| Acabamento | **Usada de obra** (barro, poeira, riscos) |
| Detalhe fino | **Tudo**: chapas → acesso → fiação |
| Física | **Peso/inércia → solo → hidráulica** |
| Ritmo | **Simulador 1:1** |

### Proporções (antes → depois)
| Item | Antes | Agora |
|---|---|---|
| Esteira | 4,6 m · sapata 0,58 | **4,9 m · 0,62** |
| Bitola | 1,22 | **1,24** |
| Lança | 5,3 | **5,7** |
| Braço | 3,1 | **3,05** |
| Altura do deck | 2,36 m | **1,88 m** (casa mais baixa) |
| Roda-guia / motriz | ±1,86 r 0,30/0,28 | **±2,0 r 0,32/0,30** |
| Quadro do chassi | 0,66 m de altura | **0,44 m** |

A casa era alta demais para a esteira: o deck ficava a 2,36 m do chão (uma 20 t fica em ~1,9 m). Baixei chassi, coroa de giro, contrapeso, capô e cabine em conjunto, o que alongou a silhueta na horizontal.

### Cabine refeita (`operatorCab`)
- colunas de canto **com espessura** (0,10) e travessas em volta do vidro;
- **janela grande em cima + chapa embaixo** (é assim que a cabine real é feita) nos dois lados;
- **porta do lado de fora** (−X) com Batente nas duas bordas, soleira, **dobradiças com cinta**, maçaneta;
- **degraus + corrimão** de acesso em tubo;
- teto com **calha**, quebra-sol e **2 faróis de trabalho**;
- limpador no para-brisa, giroflex e antena;
- piso em caixão com saia (a cabine não é mais uma folha).

Vidro passou a opacidade **0,82** (menos "aquário").

### Física nova
1. **Giro com inércia**: a casa de 21,5 t acelera e freia o giro (não para na hora); `swingVel` com resposta de 2,2 s⁻¹.
2. **Vazão compartilhada**: com 2, 3 ou 4 funções ao mesmo tempo, cada uma fica **1/(1+0,42·(n−1))** mais lenta — mexer em tudo junto não é grátis.
3. **Ritmo 1:1**: lança 0,36 · braço 0,48 · caçamba 0,72 · giro 0,42 rad/s (antes 0,42/0,55/0,85/0,5).
4. **Estabilidade real**: centro de massa = 21,5 t no centro da casa **+ peso da carga na ponta da caçamba**, contra o polígono de apoio (1,5 m lateral, 2,1 m longitudinal) **e a inclinação do terreno** (roll/pitch medidos nas sapatas).
   - `stability` 0..1, mostrada no HUD: **“RISCO DE TOMBAMENTO · BAIXE A CARGA”** abaixo de 0,32;
   - a máquina **inclina de verdade** na direção do esforço (`leanX/leanZ` somados à inclinação do terreno);
   - com estabilidade baixa o giro fica 50 % mais lento.
   - Medido: chão plano com carga cheia **0,79**; encosta de 11° **0,82**; 0 NaN.

### Ainda da fila (na ordem que você escolheu)
chapas/parafusos/adesivos → acesso e segurança → fiação e mangueiras aparentes; depois sujeira e desgaste (barro nas esteiras, poeira nas chapas, riscos).

Escavadeira agora: **17.116 triângulos**. Build **685,72 kB** (gzip 178,73).

---

## Parte 27 — App para iPhone (PWA instalável)

**Pedido:** jogar deitado sem o Safari atrapalhando.

### O que mudou
| Arquivo | O que faz |
|---|---|
| `public/manifest.webmanifest` | `display: standalone`, `orientation: landscape`, tema escuro, ícones 192/512/1024 |
| `public/icons/*.png` | ícone do app (renderizado da própria escavadeira, 7 tamanhos) |
| `public/sw.js` | service worker: navegação rede-primeiro, assets cache-primeiro → abre offline |
| `index.html` | `apple-mobile-web-app-capable`, `black-translucent`, `apple-touch-icon` 180/167/152, título, banner "Adicionar à Tela de Início" |
| CSS | `env(safe-area-inset-left/right)` no HUD, sticks, botões e etiquetas (iPhone deitado tem notch nas laterais) |
| `src/main.ts` | registra o SW só em produção e mostra a dica de instalação 1 vez (iOS + Safari + fora do modo standalone) |
| `vite.config.ts` | `base: './'` (funciona em subpasta), `target: ['es2020','safari15']` |
| `capacitor.config.ts` + scripts `ios:*` | casca nativa para App Store (precisa de Mac + Xcode) |
| `.github/workflows/pages.yml` | build + deploy no GitHub Pages a cada push na `main` |

### Caminhos
1. **Hoje, no iPhone:** abrir no Safari → Compartilhar → Adicionar à Tela de Início. Abre em tela cheia, sem barras, e funciona offline.
2. **Endereço fixo:** `Settings → Pages → Source: GitHub Actions` + rodar o workflow. URL: `https://pauloandresouza888-pixel.github.io/V-deo-PDF/`.
3. **App Store:** Capacitor no Mac (`npm run ios:add` → `ios:sync` → `ios:open`), travar orientação em paisagem e esconder a barra de status no Xcode.

Detalhes passo a passo em `docs/03-app-ios.md`.

Build: **690,56 kB** (gzip 179,72). `dist/` agora sai com `index.html`, `manifest.webmanifest`, `sw.js` e `icons/`.
