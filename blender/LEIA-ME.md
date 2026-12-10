# Montar a escavadeira no Blender (e o jogo passar a usar ela)

## Por que a máquina está bugada

O modelo do Tripo é **uma malha soldada**: esteira, casa, lança, braço e caçamba
são o mesmo pedaço de malha, sem hierarquia. O jogo não sabe o que é "peça da
lança", então tudo que dava para fazer era **cortar a malha na marra** por
distância até a linha do braço. Isso funciona, mas é remendo: as juntas ficam
com chapa sobreposta, pedaços entram no grupo errado e o resultado é a máquina
torta que você viu.

O caminho certo é o inverso: **a máquina já nasce em peças**, cada uma com o
pivô exatamente na junta. Aí o jogo só gira. Não tem corte, não tem adivinhação,
não tem bug de junta.

## A regra de ouro

> O **pivô** (origem) de cada peça tem que ficar **no pino da junta**, e a peça
> tem que ser filha do pivô anterior.

```
chassi            (parado no mundo: trem de rodagem, quadro)
└── casa          (gira no giro da máquina; pivô no centro do giro)
    └── lanca     (pivô em J0, o pé da lança)
        └── braco (pivô em J1, a ponta da lança)
            └── cacamba (pivô em J2, a ponta do braço)
```

Se você modelar a peça e depois só mover o objeto para o lugar, o pivô continua
na origem antiga e a peça vai girar em volta do ponto errado. É exatamente esse
erro que deixa a máquina "toda bugada".

---

## Já tem um modelo pronto para abrir (o mais rápido)

A máquina que está no jogo foi exportada em peças e está no repositório:

```
game/public/models/escavadeira-modelada.glb
```

1. Blender → `File > Import > glTF 2.0 (.glb)` → esse arquivo.
2. No **Outliner** (canto superior direito) você vê a hierarquia pronta:

```
escavadeira
└── chassi                 (trem de rodagem, quadro, anel de giro)
    └── casa               (convés, contrapeso, capô, cabine, tanque…)
        └── lanca          (pivô em J0, no pé da lança)
            └── braco      (pivô em J1, na ponta da lança)
                └── cacamba (pivô em J2, na ponta do braço)
```

3. Cada pivô é um **Empty** e as malhas são filhas dele. Girar é só selecionar
   o Empty certo (`lanca`, `braco`…) e apertar `R`, `X`. A peça gira em volta
   da junta, porque o pivô do Empty está no pino.

**Regra para o que você acrescentar:** malha nova tem que ser **filha do mesmo
Empty** da peça (arraste no Outliner para dentro do Empty) e o pivô dela na
junta. Se você criar a peça solta e mover, ela vai girar no lugar errado.

Para exportar de volta: `File > Export > glTF 2.0 (.glb)` com **+Y Up** ligado,
**Apply Modifiers** ligado e **Animation** desligado. Salve por cima do mesmo
arquivo (ou com outro nome) e me avise — o jogo lê sozinho pelo nome das peças
(`?modelo=glb`, ou `?modelo=blender` se você salvar como
`escavadeira-blender.glb`).

Se você preferir mexer no código em vez do Blender, qualquer peça dessa máquina
está em `game/src/machines/escavadeiraModelada.ts` — dá para mudar medida, cor e
detalhe em minutos.

---

## Caminho 1 — gerar a máquina pelo script (mais rápido)

O arquivo `blender/escavadeira.py` monta uma escavadeira completa em peças, com
os pivôs certos, materiais e pose de repouso.

1. Abra o Blender (4.x).
2. Aba **Scripting** (no topo da janela) → **Open** → `blender/escavadeira.py`.
3. **Run Script** (botão ▶ ou Alt+P).
4. A máquina aparece montada, com câmera e sol. Aperte **Home** na viewport
   para enquadrar.

Daqui você tem uma base limpa para refinar: arredondar, furar, pôr adesivo,
mudar cor, acrescentar detalhe. As peças são objetos comuns, com bevel modifier
já aplicado (não precisa aplicar, o export aplica).

**Não renomeie e não solde** os objetos `chassi`, `casa`, `lanca`, `braco`,
`cacamba`. O resto você pode mexer à vontade.

### Exportar

`File > Export > glTF 2.0 (.glb)` e salve como
`game/public/models/escavadeira-blender.glb`.

No painel do export, deixe assim:

| Opção | Valor |
|---|---|
| Format | **glTF Binary (.glb)** |
| Include → Selected Objects | **desligado** |
| Transform → **+Y Up** | **ligado** |
| Data → Apply Modifiers | **ligado** |
| Animation | **desligado** |

## Caminho 2 — aproveitar a forma do Tripo

Se você quiser a forma do Tripo (que é mais bonita) com hierarquia de verdade:

1. `File > Import > glTF 2.0` → `game/public/models/escavador-tripo.glb`.
2. Selecione a malha e entre em **Edit Mode** (Tab).
3. Selecione a região da **casa** (o corpo amarelo, sem o braço) e aperte **P >
   Selection**. Repita para **lança**, **braço** e **esteiras**. Sobrou caçamba?
   Ela pode ficar de fora, o jogo desenha a dele.
4. Volte ao **Object Mode**. Agora cada pedaço é um objeto.
5. Para cada pedaço, ponha o pivô na junta: clique num ponto do pino com o botão
   direito → **Snap → Cursor to Selected**, selecione a peça →
   `Object > Set Origin > Origin to 3D Cursor`.
6. Crie os pivôs vazios com `Add > Empty > Plain Axes`, nomeie `chassi`, `casa`,
   `lanca`, `braco` (e `cacamba` se for usar), e arraste cada peça em **Object
   Properties > Relations > Parent** para o pivô certo (Parent Inverse).
7. Exporte como no caminho 1.

---

## O que o jogo faz com cada nome

| Nome no Blender | O que o jogo faz |
|---|---|
| `chassi` | raiz: anda, vira, sobe no terreno. **Não pode ter rotação própria** |
| `casa` | gira no **giro da casa** (rotação em Y) |
| `lanca` | gira em **X** com o comando da lança |
| `braco` | gira em **X** com o comando do braço |
| `cacamba` | marca o pivô da caçamba. A malha dela é **escondida** — o jogo usa a caçamba procedural, que segura a terra e encosta no terreno |
| `esteira_esq`, `esteira_dir` | só **medida** (comprimento, largura, altura do trem). A malha é escondida e a esteira que rola é desenhada pelo jogo |
| qualquer outro nome | aparece como está, pendurado no pai |

O jogo lê do arquivo: comprimento da lança (distância `lanca`→`braco`), do braço
(`braco`→`cacamba`), os ângulos de repouso (a rotação que você deixou nas peças)
e as medidas da esteira. **Então mexer no modelo não quebra a física** — mas se
você mudar o comprimento do braço no Blender, a caçamba vai alcançar mais longe
de verdade, e o terreno é escavado onde ela encostar.

## Medidas (as mesmas do jogo, para a física bater)

| Item | Valor |
|---|---|
| Comprimento do trem de rodagem | 4,9 m |
| Meio-largura (centro → meio da esteira) | 1,24 m |
| Largura da sapata | 0,62 m |
| Raio das rodas das pontas | 0,42 m |
| J0 (pivô da lança) | 0,18 · 2,16 · 1,16 (x · altura · frente) |
| J1 → J2 | lança **5,7 m**, braço **3,05 m** |
| Altura da casa | 1,14 m |
| Boca da caçamba | ~1,3 m |

## Convenção de eixos

No Blender: **Z para cima** e a **frente da máquina em -Y**. O exportador do
Blender converte para o padrão do glTF (Y para cima), e o jogo recebe a máquina
de frente para +Z sem girar nada. O script já faz essa conversão sozinho — você
escreve as medidas nas coordenadas do jogo e ele põe no lugar.

## Como testar no jogo

Depois de exportar para `game/public/models/escavadeira-blender.glb`:

```
npm run dev
```

e abra com `?modelo=blender`:

```
http://localhost:5173/?modelo=blender
```

Se o arquivo não existir ou faltar um pivô, o jogo **cai sozinho** no modelo do
Tripo — então não tem risco de ficar sem máquina.

## Checklist quando algo sair errado

| Sintoma | Causa provável |
|---|---|
| Peça gira em volta do ponto errado | pivô fora da junta (`Set Origin` no ponto do pino) |
| A peça "descola" e voa | peça não é filha do pivô (Parent errado) ou tem escala no objeto |
| Máquina deitada ou de lado | exportou sem **+Y Up**, ou modelou com a frente em +Y |
| Máquina gigante ou minúscula | a cena está em outra unidade: `Scene > Units > Scale = 1.0` |
| Braço torto | girou a malha em vez de girar o pivô (a rotação tem que estar no **empty**) |
| Sumiu tudo | pintou de material sem luz? Cheque `Material > Base Color` e o sol |
