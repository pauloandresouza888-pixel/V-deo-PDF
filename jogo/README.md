# 🏘️ Bairro Vivo

Jogo de navegador de simulação de vida (estilo The Sims), em 3D low-poly, com **multijogador em tempo real**.
Você cria um personagem, recebe uma casa, cuida das suas necessidades, trabalha, faz amigos, paga contas
e decora a casa — tudo no mesmo bairro que os outros jogadores estão usando.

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

## O que dá para fazer

- **Necessidades**: fome, energia, higiene, bexiga, diversão e social. Se ficarem no fim, o personagem passa mal.
- **Casa própria**: cada jogador novo ganha uma casa mobiliada. No **modo construção** (tecla `B`) dá para
  comprar, girar, mover e vender móveis (80% do preço).
- **Trabalho e carreira**: trabalhe no escritório (seg–sex, 9h–17h) ou em casa para subir de cargo
  (Estagiário → Presidente). Habilidades: culinária, carisma, lógica, condicionamento e criatividade.
- **Relacionamentos**: converse, elogie, conte piadas, paquere, beije, presenteie e case — com os vizinhos
  (NPCs) e com outros jogadores, que precisam aceitar o convite.
- **Contas**: à meia-noite de cada dia são cobradas as contas da casa (aluguel + 2% do valor dos seus móveis).
- **Metas**: 15 objetivos com recompensas em dinheiro.
- **Bairro**: café, escritório, academia, loja de presentes e parque (com caixas-surpresa de vez em quando).
- **Multijogador**: veja os outros jogadores andando, converse no chat, use emotes, visite casas e dê presentes.
- **Autonomia**: se você ficar parado, o personagem cuida das próprias necessidades (dá para desligar no perfil).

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
| Ajuda | `H` ou o botão `?` |

## Desempenho

O jogo ajusta a qualidade sozinho: se os quadros ficarem lentos, ele desliga primeiro os reflexos de
ambiente, depois reduz a resolução das sombras e, por último, as sombras. Para fixar um nível manualmente,
abra com `?q=N` na URL (`0` = qualidade completa … `5` = mínima), por exemplo `http://localhost:3000/?q=3`.

## Estrutura

```
jogo/
├── server.js            Servidor HTTP + WebSocket (salva em data/saves)
├── shared/              Dados puros usados pelos dois lados (catálogo, mapa, rotas, NPCs)
├── public/              Cliente: index.html, style.css e js/ (Three.js em ES modules)
└── tools/               Scripts internos de teste (não são necessários para jogar)
```

O progresso de cada jogador fica salvo no navegador (token em `localStorage`) e no servidor (`data/saves`).
