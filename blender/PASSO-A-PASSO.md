# Passo a passo — abrir a escavadeira no Blender e mexer nela

> Antes de tudo: o Blender **não roda em celular**. Roda em computador
> (Windows, Mac ou Linux). Se você só tem celular, pule para o fim deste
> arquivo: lá tem o caminho alternativo.

---

## 1. Instalar o Blender (só na primeira vez)

1. Abra **blender.org/download** no computador.
2. Baixe a versão mais nova (4.x) para o seu sistema.
3. Instale como qualquer programa (no Windows é `.msi`, no Mac é `.dmg`).
4. Abra o Blender. Vai aparecer a tela de splash — clique fora dela para
   fechar.

## 2. Baixar o modelo

Abra este link e salve o arquivo (não precisa descompactar nada):

```
https://raw.githubusercontent.com/pauloandresouza888-pixel/V-deo-PDF/main/game/public/models/escavadeira-modelada.glb
```

Se o link der erro, use a página no GitHub (tem botão **Download**):

```
https://github.com/pauloandresouza888-pixel/V-deo-PDF/blob/main/game/public/models/escavadeira-modelada.glb
```

Guarde o arquivo numa pasta fácil de achar (por exemplo `Documentos/garimpo/`).

## 3. Importar

1. No Blender: menu **File → Import → glTF 2.0 (.glb/.gltf)**.
2. Escolha o `escavadeira-modelada.glb` e clique em **Import glTF 2.0**.
3. A máquina aparece na tela — ela vem em **6 objetos** (`chassi`, `casa`,
   `lanca`, `braco`, `cacamba` e os vidros da cabine). Se você tinha aberto
   uma versão antiga, apague tudo antes de importar de novo.
4. Aperte **Home** (ou `View → Frame All`) para enquadrar.
5. Se você abriu o Blender e já tinha o cubo padrão, apague ele antes:
   clique no cubo e aperte **X → Delete**.

## 4. Conhecer a cena

No canto de cima à direita fica o **Outliner** (a lista de objetos). Clique na
setinha ao lado de `escavadeira` e você vê:

```
escavadeira
└── chassi
    └── casa
        └── lanca
            └── braco
                └── cacamba
```

Dentro de cada um desses tem as malhas da peça (`chassi_peca1`, `casa_cabine`,
`lanca_peca3`…). **Os cinco nomes maiúsculos são os pivôs** — são os que você
gira.

## 5. Testar que o pivô está certo (faça isso primeiro)

1. Clique em **`lanca`** no Outliner.
2. Aperte **R** e depois **X** — mova o mouse: a lança gira.
3. Clique com o botão esquerdo para confirmar (ou **Esc** para cancelar).
4. **Ctrl+Z** para desfazer.

A lança tem que girar **no pé dela** (junto da casa), não no meio do ar. Se
girar no lugar errado, o pivô está fora da junta — pare e me avise.

## 6. Mexer na forma de uma peça

1. No Outliner, clique na malha que você quer mudar (ex.: `casa_cabine`).
2. Aperte **Tab** para entrar em **Edit Mode** (a peça fica laranja).
3. Selecione o que quiser:
   - **clique** num vértice / aresta / face;
   - **B** = seleção por caixa;
   - **A** = seleciona tudo, **Alt+A** = nada.
4. Mova com **G**, gire com **R**, escale com **S** (aperte X/Y/Z para travar
   no eixo).
5. **Tab** de novo para voltar ao Object Mode.

Dica: no canto de cima à esquerda da viewport, deixe em **Wireframe** (ou aperte
**Z** e escolha *Wireframe*) para enxergar a peça por dentro.

## 7. Acrescentar detalhe novo

1. `Add → Mesh → Cube` (ou Cylinder, etc.): a peça nasce solta.
2. Modele ela com **G / R / S** (no Object Mode, sem Tab).
3. **Agora o mais importante:** ela tem que ficar **filha do pivô certo**.
   - Clique na peça nova, depois **Shift+clique** no pivô (ex.: `casa`).
   - Aperte **Ctrl+P → Object (Keep Transform)**.
4. Confira no Outliner: a peça nova tem que estar indentada embaixo do pivô.

Se você pular o passo 3, a peça fica no lugar quando você gira a casa — e
"descola" da máquina. É esse o erro que deixa tudo bugado.

## 8. Cor e material

1. Selecione a malha.
2. Aba **Material** (bolinha vermelha, no painel da direita, embaixo).
3. Em **Base Color**, clique na cor e escolha.
4. Para usar um material que já existe: clique no seletor ao lado de *New* e
   escolha, por exemplo, `pintura` (o amarelo) ou `chassi` (o cinza escuro).

### 8b. Textura (imagem pintada na peça)

Se em vez de cor lisa você quiser **textura** (ferrugem, sujeira, letras), o
caminho é este — o jogo já aceita, a imagem vai embutida no `.glb`:

1. Selecione a **malha** (ex.: `casa_cabine`), não o pivô.
2. **Tab** para entrar no Edit Mode, **A** para selecionar tudo.
3. **U** → **Smart UV Project** → **OK** (isso "desembrulha" a peça; sem isso
   a textura escorrega).
4. **Tab** para voltar. Na aba **Material**, em **Base Color** clique na
   bolinha à esquerda do nome da cor e escolha **Image Texture**.
5. Clique em **New** para criar a imagem: **1024 × 1024** já basta. Depois
   **Open** para usar uma imagem que você já tenha pintado.
6. Para pintar dentro do Blender: no menu de modos (canto esquerdo), escolha
   **Texture Paint** e pinte direto na peça.
7. Antes de exportar: **Image → Save As** (salve o `.png`), senão a pintura
   fica só na memória e some.
8. Exporte como sempre — o `.glb` guarda a imagem dentro dele, não precisa me
   mandar o `.png` separado.

## 9. Exportar de volta

1. **File → Export → glTF 2.0 (.glb/.gltf)**.
2. No painel da direita, confira:
   - **Format**: glTF Binary (.glb)
   - **Include → Selected Objects**: desligado
   - **Transform → +Y Up**: **ligado**
   - **Data → Apply Modifiers**: **ligado**
   - **Animation**: desligado
3. Salve com o nome **`escavadeira-modelada.glb`** (pode sobrescrever) na
   mesma pasta do arquivo original.
4. **Se o arquivo ficar grande** (o envio pelo navegador aceita até 25 MB):
   - **Data → Compression → Draco** ligado (o jogo já sabe abrir; o arquivo cai
     para uma fração do tamanho);
   - a imagem da textura em **1024 × 1024** e salva como `.png` — 4K não
     aparece diferente no jogo, só pesa;
   - se ainda passar de 25 MB, no Edit Mode: **A** → **M** → *Merge by Distance*
     e, nas peças muito detalhadas, um **Decimate** em 0.5.

> **A pose que ficar salva é a pose de partida no jogo.** Deixe a máquina numa
> pose natural (braço para a frente, caçamba encostada no chão) — é assim que
> ela aparece quando o jogo abre. Depois, no jogo, cada junta anda cerca de
> 60° para cada lado a partir dessa pose, então não precisa deixar a caçamba no
> chão exatamente: só não salve com o braço todo enrolado em cima da máquina.

## 10. Colocar no jogo

Duas opções:

**A) Subir aqui pelo navegador** — é o caminho mais rápido. Abra este link e
arraste o arquivo (o nome tem que ser exatamente `escavadeira-modelada.glb`):

```
https://github.com/pauloandresouza888-pixel/V-deo-PDF/upload/main/game/public/models
```

Depois é só me avisar. Eu confiro os pivôs e publico o jogo.

**B) Você mesmo coloca** (se estiver com o projeto no computador):
1. Copie o arquivo para `game/public/models/escavadeira-modelada.glb`
   (substituindo o antigo).
2. Rode o jogo: `cd game && npm run dev`.
3. Abra com **`?modelo=glb`** no final do endereço:
   `http://localhost:5173/?modelo=glb`

## 11. Se der problema

| O que aconteceu | O que fazer |
|---|---|
| Peça gira no meio do ar | o pivô saiu da junta: selecione a malha → `Object → Set Origin → Origin to 3D Cursor`, com o cursor no pino |
| Peça descola ao girar | ela não é filha do pivô (refaça o passo 7.3) |
| Máquina deitada | exportou sem **+Y Up** |
| Máquina gigante/minúscula | a cena está em outra unidade: `Scene → Units → Scale = 1.0` |
| Braço torto | você girou a **malha** em vez de girar o **pivô**; a rotação tem que ficar no Empty |
| Não sei onde cliquei errado | **Ctrl+Z** desfaz; **Ctrl+Shift+Z** refaz |
| A caçamba está virada | clique no Empty `cacamba` → **R** **Y** **180** (vira de lado) ou **R** **X** **180** (vira de cabeça) — teste os dois e fique com o que parecer certo |

---

## Se você está só com o celular

O Blender não roda em celular. Duas saídas:

1. **Eu ajusto aqui, no código.** Diga o que quer mudar (esteira mais larga,
   lança mais grossa, cor, cabine maior, caçamba diferente…) que eu mexo em
   `game/src/machines/escavadeiraModelada.ts`, gero o GLB novo e publico. O
   resultado aparece no jogo em minutos.
2. **App de modelagem 3D no celular** (Prisma3D, Nomad Sculpt): dá para modelar,
   mas não abre esse GLB com as peças e os pivôs organizados — serve só para
   modelar peça solta.

Para quem quer resultado rápido, o caminho 1 é o mais direto: você descreve e
eu modelo.
