# 🏘️ Bairro Vivo

Jogo de navegador de simulação de vida (estilo The Sims), em 3D low-poly, com **multijogador em tempo real**.
Você cria um personagem, recebe uma casa, cuida das suas necessidades, trabalha, faz amigos, paga contas
e decora a casa — em quatro ilhas que os outros jogadores estão usando.

## Como jogar

1. Instale as dependências e suba o servidor:

   ```bash
   cd jogo
   npm install
   npm start
   ```

2. Abra `http://localhost:3000` no navegador (Chrome, Edge, Firefox ou Safari).
   Para jogar com amigos na mesma rede, use o IP do computador onde o servidor está rodando
   (`http://SEU_IP:3000`). A porta pode ser trocada com `PORT=8080 npm start`.

3. O jogo abre com uma tela de carregamento e depois o **menu inicial**, em dois passos:
   **1 · Onde morar** (escolha a ilha, com a descrição e o número de moradores on-line) e
   **2 · Seu morador** (nome e visual, com o personagem aparecendo ao vivo). Quem já jogou vê
   **Continuar como…** e pode trocar de ilha. No rodapé ficam *Como jogar*, *Gráficos* e *Som*.

## O que dá para fazer

- **Necessidades**: fome, energia, higiene, bexiga, diversão e social. Se ficarem no fim, o personagem passa mal.
- **Casa própria**: ao criar o personagem você escolhe a ilha e ganha uma das 28 casas (6 bangalôs na
  Ilha do Paraíso, 6 casas coloniais em Porto Azul, 4 lofts na Metrópole e 12 casas na Vila Serena),
  já mobiliada. No **modo construção** (tecla `B`) dá para comprar, girar, mover e vender móveis
  (80% do preço). São 67 móveis no catálogo.
- **Trabalho e carreira**: o expediente é de segunda a sexta, das 9h às 17h. Há seis tipos de lugar
  para trabalhar (vários deles espalhados pelas ilhas); quanto melhor o seu humor e mais alta a
  habilidade do lugar, maior o salário por hora.

  | Lugar | Habilidade | Salário |
  | --- | --- | --- |
  | Escritório | Lógica | ×1,0 |
  | Mercado | Carisma | ×0,9 |
  | Restaurante | Culinária | ×1,0 |
  | Hospital | Lógica | ×1,25 |
  | Escola | Criatividade | ×1,1 |
  | Fábrica | Condicionamento | ×1,0 |

  Trabalhar em casa também conta para subir de cargo (Estagiário → Presidente).
  Habilidades: culinária, carisma, lógica, condicionamento e criatividade.
- **Lazer e vida na cidade**: assista a um filme no cinema (com pipoca), corte o cabelo na barbearia,
  estude na escola ou na biblioteca, pinte no estúdio de arte, treine na academia, tome um café,
  almoce no restaurante, descanse no hospital e ache caixas-surpresa no parque. Na praia dá para tomar
  sol, jogar vôlei, descansar na rede, aquecer-se na fogueira e observar a paisagem do posto de
  salva-vidas; na cidade há carrinhos de lanche, balanço, escorrega e caixa de areia.
- **Relacionamentos**: converse, elogie, conte piadas, paquere, beije, abrace, presenteie e case — com os
  64 vizinhos (NPCs) e com outros jogadores, que precisam aceitar o convite.
- **Clima**: o tempo muda sozinho entre sol, nublado e chuva (o ícone fica ao lado do relógio). Quando chove
  o bairro fica molhado, a chuva não entra nos prédios, o som fica abafado lá dentro e os vizinhos procuram
  lugares cobertos. Ao ar livre, dá para **dançar na chuva**.
- **Bicicleta**: compre a sua na loja (tecla `X` ou o botão da barra de ferramentas) e pedale pelo bairro —
  é bem mais rápido que andar a pé.
- **Mapa, táxi e balsa**: o mapa (tecla `T`) mostra a ilha atual, onde você está, a distância até cada
  lugar e o preço do táxi. Dá para ir a pé ou de táxi. Para trocar de ilha, pegue a **balsa** (grátis)
  pelo mapa ou pelo píer; na Metrópole, o **metrô** (§3) leva você para outro ponto da mesma ilha.
- **Pet**: adote um cachorro ou um gato na loja e dê um nome. Clique nele para acariciar, brincar, alimentar
  (§5), chamar ou pedir para ficar; ele segue você, passeia, dorme na caminha e passa fome e sono.
- **Contas**: à meia-noite de cada dia são cobradas as contas da casa (aluguel + 2% do valor dos seus móveis).
- **Metas**: 24 objetivos com recompensas em dinheiro.
- **Multijogador**: veja os outros jogadores andando, converse no chat, use emotes, visite casas e dê presentes.
- **Autonomia**: se você ficar parado, o personagem cuida das próprias necessidades (dá para desligar no perfil).

## As ilhas

O mundo tem 374 × 300 células e quatro ilhas ligadas por balsas gratuitas. Cada ilha tem porto,
caixa-surpresa, vizinhos e rotina próprios.

| Ilha | O que tem |
| --- | --- |
| Ilha do Paraíso | 6 bangalôs de palha, praia com espreguiçadeiras, rede de vôlei, fogueira, redes de descanso, posto de salva-vidas, farol e quiosques |
| Porto Azul | 6 casas coloniais de telha, calçadão à beira-mar, porto com barcos, praia, igreja, farol e praças |
| Metrópole | 4 lofts, 8 arranha-céus, avenidas largas, cinema, metrô, parque central e carrinhos de lanche |
| Vila Serena | 12 casas de duas águas com jardim, ruas arborizadas com carros estacionados, parque com balanço, escorrega e caixa de areia |

Em todas há mercado, restaurante, hospital, escola, fábrica, escritório, loja de presentes e estúdio
de arte. Café, academia, biblioteca e barbearia ficam em três delas; o cinema é exclusividade da
Metrópole e a igreja, de Porto Azul.

## Controles

| Ação | Como |
| --- | --- |
| Andar / interagir | Clique no chão, em um móvel ou em uma pessoa |
| Mover a câmera | Arraste com o botão esquerdo (ou um dedo), `WASD`/setas |
| Girar a câmera | `Q` / `E` ou arrastar com o botão direito |
| Zoom | Roda do mouse, `+` / `−` (no celular: gesto de pinça) |
| Centralizar no personagem | `Espaço` |
| Modo construção | `B` (`R` gira, `Delete` vende, `Esc` cancela) |
| Chat | `Enter` ou `C` (`/ajuda` mostra os comandos) |
| Perfil / Jogadores online | `P` / `M` |
| Mapa e táxi | `T` |
| Montar / descer da bicicleta | `X` |
| Ajuda | `H` ou o botão `?` |

## Gráficos

- **Pós-processamento**: oclusão de ambiente, brilho (bloom), tone mapping fílmico e gradação de cor
  (vinheta, granulação e uma leve aberração cromática).
- **Shaders de superfície**: variação procedural de cor e rugosidade, sombras de nuvens passando pelo
  bairro, gramado e asfalto com relevo fino, folhas balançando ao vento.
- **Céu**: nuvens procedurais, sol e lua, estrelas à noite; o mapa de reflexos é regerado a partir do
  próprio céu ao longo do dia.
- **Noite**: os postes mais próximos acendem luzes de verdade, as janelas brilham e o interior dos
  prédios fica iluminado.
- **Chuva**: piso molhado e escurecido, poças com reflexo e ondulações das gotas.

Em **Configurações → Gráficos** (ou no rodapé do menu inicial) dá para escolher entre Automático, Alto,
Médio e Baixo. No modo Automático o jogo começa num nível intermediário, sobe um nível de cada vez
enquanto os quadros forem rápidos e desce assim que ficarem lentos, sem voltar ao nível que ficou
pesado demais. Para fixar um nível pela URL, use `?q=N` (`0` = completo … `5` = mínimo), por exemplo
`http://localhost:3000/?q=3`.

Sem aceleração de hardware (WebGL por software, como no SwiftShader) o jogo abre direto no nível
mínimo, com meia resolução, e avisa no menu. Se a imagem cair (perda de contexto WebGL) o jogo tenta
retomar sozinho; se não conseguir, mostra um aviso com os botões **Recarregar** e **Abrir em modo
leve** (`?q=5`). Erros de carregamento também aparecem como aviso, nunca como tela em branco.

## Estrutura

```
jogo/
├── server.js            Servidor HTTP + WebSocket (salva em data/saves)
├── shared/              Dados puros usados pelos dois lados (catálogo, mapa, rotas, NPCs, clima)
├── public/              Cliente: index.html, style.css e js/ (Three.js em ES modules)
└── tools/               Scripts internos de teste (não são necessários para jogar)
```

O progresso de cada jogador fica salvo no navegador (token em `localStorage`) e no servidor (`data/saves`).
As casas decoradas pelos jogadores ficam em `data/lots.json`.
