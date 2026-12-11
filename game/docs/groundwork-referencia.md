# Referência: Groundwork Simulator — o que copiar, e onde encaixa

Comparação feita com as capturas enviadas: o nosso jogo (foto 1) ao lado de três telas do Groundwork.

## O que o Groundwork tem que nós ainda não temos

1. **Terreno ondulado e macio, sem aresta reta.** O nosso primeiro plano é um plano de barro com pedrinhas soltas; lá o chão sobe e desce em lombadas arredondadas, com transição suave entre monte e piso.
2. **Margem de capim irregular comendo o barro.** Não é uma linha: o capim avança em pontas sobre a terra batida.
3. **Terra molhada com veios escuros.** Manchas escuras e estrias onde a esteira passou e onde a água escorreu — contraste alto, não uniforme.
4. **Monte de escavação com silhueta de "colher de sorvete"**: montes isolados, arredondados, com sombra própria.
5. **Caçamba com cascalho fino e arredondado**, muitos grãos pequenos, não blocos — e a carga aparece **acima** da borda da caçamba.
6. **HUD de carga em m³ e %**: "BUCKET FILL 1.40 M³ 42%".
7. **Marcas de esteira/roda fundas** e rastro persistente no barro.
8. **Céu claro e luz chapada**; o nosso jogo na chuva fica com tudo marrom uniforme.

## Onde cada coisa encaixa no nosso código

| Referência | Onde entra | Estado |
|---|---|---|
| Terreno ondulado/macio | `ChunkVolume` (`surface nets`) — a malha nova já faz lombada suave; falta ligar no jogo e usar resolução maior perto da câmera | base pronta |
| Capim invadindo a terra | `terrain.ts` (máscara de capim) + material | a fazer |
| Veios escuros de molhado | `solo.ts` já tem tipo e umidade por célula; falta virar mancha no material do terreno | dados prontos, visual falta |
| Monte arredondado | `soilPile.ts` + `granular.ts` (pilha) | a fazer |
| Cascalho fino na caçamba | `poolTorroes` já prende torrão de 9,5 cm; basta reduzir o raio e aumentar a quantidade presa | ajuste simples |
| HUD m³ e % | `main.ts` — já temos `CAPACITY_M3 = 2.2` e volume preso | a fazer (fácil) |
| Marca de esteira | `terrain` + textura de decalque | a fazer |

## Ordem proposta

1. **HUD em m³ e %** (barato, aparece na hora).
2. **Cascalho fino**: torrão de 6 cm em vez de 9,5 cm, mais quantidade, carga acima da borda.
3. **Chunk volumétrico ligado no jogo** com resolução adaptativa — é o que dá a lombada macia e a beira de vala do Groundwork.
4. **Molhado visível**: manchas escuras onde `solo.umidade` é alta e rastro onde a esteira passou.
5. **Capim invadindo** as bordas de terra.
