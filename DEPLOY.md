# Hospedar o Bairro Vivo (grátis)

O jogo é **multiplayer**: precisa de um servidor Node.js com WebSocket
(`server.js`). Plataformas de páginas estáticas (GitHub Pages, Netlify static)
**não servem** — não rodam o servidor de jogadores.

O app está na subpasta `jogo/` (contém `server.js`, `public/`, `shared/` e
`package.json` com as dependências `three` e `ws`).

## Opção recomendada: Render.com (grátis)

Render roda Node.js, suporta WebSocket e faz deploy automático do GitHub.

1. Crie uma conta gratuita em **https://render.com**.
2. Em **New → Web Service**, escolha **Connect to GitHub** e selecione o repo
   `pauloandresouza888-pixel/V-deo-PDF`.
3. O Render lê o `render.yaml` (já criado) e monta o app automaticamente
   (runtime Node, pasta `jogo/`, porta 3000).
4. Clique em **Create**. O deploy leva alguns minutos.
5. Quando ficar **Live**, a URL pública aparece (algo como
   `https://bairro-vivo-xxx.onrender.com`). Abra no navegador/celular.

No tier gratuito o serviço "dorme" após ~15 min sem acesso e acorda em poucos
segundos ao receber um acesso — normal para um uso pessoal.

## Alternativa: Northflank (grátis)

1. Crie conta em **https://northflank.com**.
2. Crie um serviço **Deploy** conectando o mesmo repo GitHub.
3. Defina:
   - **Container image / build**: use o build do GitHub (repo).
   - **Working directory**: `jogo`
   - **Start command**: `node server.js`
   - **Port**: `3000` (exposta)
4. Deploy e a URL pública aparece.

## Notas

- Os dados do jogo (`jogo/data/`) são criados em tempo de execução no servidor.
- Para atualizar o jogo: só empurrar as mudanças para o branch — o deploy
  automático (Render) recolhe automaticamente.
