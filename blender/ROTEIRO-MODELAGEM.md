# Roteiro de modelagem — escavadeira no Blender

Cada **tarefa** abaixo é pequena e independente: dá para fazer uma por dia, ou
tudo de uma vez. Toda tarefa tem as teclas, a medida em metros e o **conferido**
(o que você tem que ver quando termina). Se travar, me manda print.

Arquivo base: **`game/public/models/escavadeira-modelada.glb`**

---

## Aula 0 — o mínimo para não se perder (5 minutos)

| Tecla | O que faz |
|---|---|
| **Botão do meio do mouse** (arrastar) | gira a câmera |
| **Shift + botão do meio** | desloca a câmera |
| **Roda do mouse** | aproxima / afasta |
| **Home** | enquadra tudo |
| **Numpad 1 / 3 / 7** | vista de frente / lado / cima |
| **Z** | menu de visualização (escolha *Solid* ou *Material Preview*) |
| **Tab** | entra e sai do **Edit Mode** da peça selecionada |
| **1 / 2 / 3** (no Edit Mode) | seleciona vértice / aresta / face |
| **G / R / S** | move / gira / escala (aperte X, Y ou Z para travar no eixo) |
| **Ctrl+Z** | desfaz (é seu melhor amigo) |
| **Ctrl+S** | salva o `.blend` (faça isso de tempo em tempo) |

**Regra de ouro do arquivo:** os cinco nomes `chassi`, `casa`, `lanca`,
`braco`, `cacamba` são os **pivôs**. Não renomeie, não apague, não gire a não
ser que seja de propósito. Tudo que você criar tem que ficar **filho** de um
deles (`Ctrl+P → Object (Keep Transform)`).

---

## Aula 1 — conferir o arquivo (1 minuto)

1. `File → Import → glTF 2.0` → importa o GLB.
2. **Home**.
3. Troque para **Material Preview** (Z → Material Preview) e veja se está
   amarelo.
4. No Outliner, confira: `chassi → casa → lanca → braco → cacamba`.

**Conferido:** máquina amarela, 5 pivôs na árvore.

---

## Aula 2 — cabine (a peça que mais aparece de perto)

Selecione `casa` no Outliner e olhe a cabine (a caixa com vidros azuis).

**2.1 — moldura dos vidros**
1. Clique no objeto `casa_malha` (o maior), aperte **Tab**.
2. **3** (modo face). Clique numa face de vidro.
3. **I** (inset) → digite `0.03` → Enter.
4. **E** (extrude) → digite `-0.02` → Enter. Repita em cada vidro.
5. **Tab** para sair.

**Conferido:** cada vidro tem um rebaixo de 3 cm em volta.

**2.2 — porta da cabine**
1. Ainda em `Tab`, **3**, selecione a face lateral esquerda da cabine.
2. **I** → `0.06` → Enter. **E** → `-0.03` → Enter.
3. **Tab**. Agora é só pintar essa parte de outra cor (Aula 7).

**2.3 — degrau e corrimão de acesso**
1. `Add → Mesh → Cube`. Aperte **S** → `0.18` → Enter; **S** **Z** → `0.15`; **S** **X** → `2.5`.
2. **G** **Z** → `0.5` para subir até a altura do degrau que já existe.
3. `Shift+clique` em **`casa`** → **Ctrl+P → Object (Keep Transform)**.
4. Nomeie: **F2** → `degrau_cabine`.

**2.4 — dentro da cabine (opcional, só aparece se a câmera entrar)**
Banco: `Add → Mesh → Cube`, **S** `0.3`, **S** **Z** `0.5`, e pai = `casa`.
Volante: `Add → Mesh → Torus`, **S** `0.12`, **R** **X** `60`.

---

## Aula 3 — lança e braço

**3.1 — reforço no pé da lança (aquele ponto que sempre amassa)**
1. Selecione `lanca`, aperte **Tab**.
2. **3** e clique na lateral do pé da lança (perto do pino).
3. **I** `0.05` → **E** `0.02` → **Tab**.
4. Repita do outro lado.

**3.2 — abraçadeiras das mangueiras**
As mangueiras já existem (os tubos escuros em cima). Falta prendê-las:
1. `Add → Mesh → Torus`, **S** `0.06`, **S** **Z** `0.6`.
2. **G** até envolver uma mangueira, no meio da lança.
3. **Shift+D** e mova para a próxima posição (3 no total).
4. Selecione os 3, `Shift+clique` em **`lanca`** → **Ctrl+P** (Keep Transform).
5. Nomeie `abracadeiras`.

**3.3 — pino da ponta (onde a lança encontra o braço)**
Já existe. Se quiser melhorar: selecione o cilindro do pino, `Tab`, **3**,
`I 0.02` → `E 0.01`, **Tab**.

---

## Aula 4 — caçamba

**4.1 — dentes mais afiados**
1. Selecione `cacamba`, **Tab**, **1** (vértice).
2. Dê **Z** → *Wireframe* para ver dentro.
3. Selecione a ponta de um dente (a face da frente), **S** e puxe para `0.6`
   no eixo X para afinar, e **G Z** para baixar a ponta.
4. Repita nos 5 dentes (ou selecione todos e faça de uma vez).
5. **Tab**.

**4.2 — cortadeira (a chapa da boca)**
1. **Tab**, **3**, selecione a face reta da boca (a borda de corte).
2. **I** `0.04` → **E** `0.03` → **Tab**.
3. Material: use `aco` (aço claro).

**4.3 — orelhas do pino**
Já existem. Se quiser engrossar: selecione a face da orelha, **E** `0.02`.

---

## Aula 5 — casa (contrapeso, capô, convés)

**5.1 — grelha lateral do capô**
1. **Add → Mesh → Cube**, **S** **X** `0.02`, **S** **Y** `0.25`, **S** **Z** `0.35`.
2. Posicione na lateral do capô (perto da traseira) e dê **Shift+D** 5 vezes,
   descendo `0.12` entre cada uma.
3. Selecione as 6, pai = **`casa`**. Nomeie `grelha`.

**5.2 — escada de acesso (traseira esquerda)**
1. **Add → Mesh → Cube**, **S** **X** `0.02`, **S** **Y** `0.03`, **S** **Z** `0.5`
   (as duas longarinas).
2. **Shift+D** e separe `0.3` em X.
3. **Add → Mesh → Cube**, **S** **X** `0.17`, **S** **Y** `0.03`, **S** **Z** `0.02`
   (os degraus) — **Shift+D** 4 vezes, subindo `0.22` cada.
4. Selecione tudo, `Ctrl+J` (junta num objeto só), pai = **`casa`**,
   nomeie `escada`.

**5.3 — corrimão do convés**
Já existe um tubo. Para dar volume: selecione, **Tab**, **A**, **E** `0.02`
(extrudar a espessura), **Tab**.

---

## Aula 6 — pintura e materiais

**6.1 — cores da casa**
1. Selecione o objeto da casa, aba **Material** (bolinha vermelha).
2. Clique no material `pintura` e mude **Base Color** para o amarelo que você
   quiser (o atual é `#f0b016`).

**6.2 — chapa de aço**
Use o material `chassi` (cinza escuro) nas peças de desgaste: dentes, cortadeira,
pinos, degraus.

**6.3 — ferrugem e uso (opcional)**
1. **Add → Mesh → Plane**, **S** `0.15`, encoste na latera da caçamba.
2. Material novo: **Base Color** `#6b3f22`, **Roughness** `0.9`.
3. Pai = `cacamba`.

---

## Aula 7 — exportar e me mandar

1. **Ctrl+S** no `.blend` (guardar o trabalho).
2. `File → Export → glTF 2.0 (.glb)`.
3. Confira: **glTF Binary**, **+Y Up ligado**, **Apply Modifiers ligado**,
   **Animation desligado**.
4. Salve como `escavadeira-modelada.glb` (sobrescreve o original).
5. **Anexe o arquivo aqui na conversa.** Eu confiro os pivôs, publico no jogo e
   te digo o que mudou no site.

---

## Ordem sugerida (se quiser fazer aos poucos)

| Dia | Tarefa | Tempo |
|---|---|---|
| 1 | Aula 0 e 1 (familiarizar) | 10 min |
| 2 | Aula 2 (cabine) | 30 min |
| 3 | Aula 3 (lança e braço) | 20 min |
| 4 | Aula 4 (caçamba) | 20 min |
| 5 | Aula 5 (casa) | 30 min |
| 6 | Aula 6 (pintura) | 15 min |
| 7 | Aula 7 (exportar e mandar) | 5 min |

## Se travar

| O que aconteceu | O que fazer |
|---|---|
| A peça descola quando giro a máquina | ela não é filha do pivô: **Ctrl+P → Object (Keep Transform)** com o pivô selecionado por último |
| Girei sem querer | **Ctrl+Z** |
| Não acho o objeto | Outliner, digite o nome na barra de busca |
| A malha ficou preta | tem face invertida: `Tab` → **A** → `Shift+N` (recalcular normais) |
| Não sei se quebrei algo | `File → Revert` volta ao último save |

Me diz por qual aula você quer começar que eu detalho ainda mais aquela parte
(com as medidas exatas da peça).
