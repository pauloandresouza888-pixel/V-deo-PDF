# Estado da produção

## Disponíveis
- Aula 1: versão introdutória, cerca de 1min24s; ampliar para 5–10 minutos.
- Aula 2: reconstruída com a narração recuperada a2s4; vídeo validado por decodificação, 3min07s; ainda ampliar.
- Aula 3: construída com as sete cenas a3s1 até a3s7, 7min03s; vídeo validado por decodificação.

## Retentativas
Os quatro arquivos originalmente ausentes (a2s4, a3s1, a3s2, a3s4) foram recuperados. a3s2 exigiu duas chamadas e a3s4 três.
Foram adicionados a3s6 e a3s7. Uma cena extra de revisão a3s8 falhou na síntese e não está incluída no vídeo. A Aula 3 usa apenas arquivos existentes. Não há arquivo vazio substituindo a narração.

## Pendente
- Nova tentativa da cena opcional a3s8 (revisão de input, int, if/else e exercício de pontos).
- Ampliar e revisar a sincronização didática das aulas 1 e 2.
- Produzir roteiros, narrações e vídeos das aulas 4–20. Os itens da playlist são planejamento, não vídeos produzidos.
- Revisão audiovisual humana: a checagem de decodificação não garante sincronização entre cada fala e linha de código.

## Build
Requer Pillow, mutagen e imageio-ffmpeg (ambiente usado: /tmp/videovenv).

```
/tmp/videovenv/bin/python curso-python/videos/build_video.py 2
/tmp/videovenv/bin/python curso-python/videos/build_video.py 3
```

Cada execução reconstrói o vídeo correspondente; frames temporários são removidos após codificar cada cena. Narrações e vídeos finais ficam na pasta videos. O curso ainda não está completo.
