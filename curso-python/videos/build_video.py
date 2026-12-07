#!/usr/bin/env python3
"""Produz videoaulas animadas (MP4) a partir de cenas + narração."""
import os, re, subprocess, shutil
from PIL import Image, ImageDraw, ImageFont
from mutagen.mp3 import MP3
import imageio_ffmpeg

W, H, FPS = 1280, 720, 12
FFMPEG = imageio_ffmpeg.get_ffmpeg_exe()
BASE = os.path.dirname(os.path.abspath(__file__))
AUDIO = os.path.join(BASE, "audio")
FRAMES_ROOT = "/tmp/vframes"

BG_TOP = (11, 18, 32); BG_BOT = (18, 32, 56)
PANEL = (18, 31, 56); DARK = (10, 15, 28)
YELLOW = (255, 212, 59); BLUE = (75, 139, 190)
TEXT = (232, 238, 247); MUTED = (147, 164, 189); GREEN = (46, 204, 113)
CODE_FG = (201, 231, 255); STR_FG = (255, 212, 59); KW_FG = (255, 126, 219); NUM_FG = (255, 170, 80)

FD = "/usr/share/fonts/truetype/dejavu"
def F(name, size): return ImageFont.truetype(os.path.join(FD, name), size)
FB = lambda s: F("DejaVuSans-Bold.ttf", s)
FR = lambda s: F("DejaVuSans.ttf", s)
FMB = lambda s: F("DejaVuSansMono-Bold.ttf", s)
FMR = lambda s: F("DejaVuSansMono.ttf", s)

def mp3_dur(path): return MP3(path).info.length + 0.5

def make_bg():
    img = Image.new("RGB", (W, H)); d = ImageDraw.Draw(img)
    for y in range(H):
        t = y / H
        c = tuple(int(BG_TOP[i] + (BG_BOT[i] - BG_TOP[i]) * t) for i in range(3))
        d.line([(0, y), (W, y)], fill=c)
    return img
BG = make_bg(); BLACK = Image.new("RGB", (W, H), (0, 0, 0))

def topbar(d, label):
    d.rounded_rectangle([40, 26, 170, 66], 12, fill=YELLOW)
    d.text((105, 46), label, font=FB(24), fill=(26, 26, 26), anchor="mm")
    d.text((W - 40, 46), "Python do Zero ao Jogo", font=FR(22), fill=MUTED, anchor="rm")

def dots(d, idx, total):
    cx = W // 2 - (total - 1) * 22
    for i in range(total):
        x = cx + i * 44
        col = YELLOW if i == idx else (GREEN if i < idx else (60, 75, 100))
        d.ellipse([x - 9, H - 44, x + 9, H - 26], fill=col)

def fade(img, t, dur):
    a = 1.0
    if t < 0.35: a = t / 0.35
    if t > dur - 0.35: a = max(0.0, (dur - t) / 0.35)
    return Image.blend(BLACK, img, a) if a < 1.0 else img

KEYWORDS = {"print","import","for","in","range","if","else","while","elif","int","input","True","False","not","and","or","def","return","random"}
TOKEN = re.compile(r'("[^"]*")|(\b\d+\.?\d*\b)|([A-Za-z_][A-Za-z0-9_]*)')
def code_colors(code):
    cols = [CODE_FG] * len(code)
    for m in TOKEN.finditer(code):
        s, e = m.span()
        c = STR_FG if m.group(1) else (NUM_FG if m.group(2) else (KW_FG if m.group(3) in KEYWORDS else CODE_FG))
        for i in range(s, e): cols[i] = c
    return cols

def draw_code_typed(d, x, y, code, font, nchars, cursor_on, line_h=58):
    cols = code_colors(code); cw = font.getlength("M")
    ln = 0; col = 0
    for i, ch in enumerate(code):
        if i >= nchars: break
        if ch == "\n": ln += 1; col = 0; continue
        if ch != " ": d.text((x + col * cw, y + ln * line_h), ch, font=font, fill=cols[i])
        col += 1
    if cursor_on and nchars < len(code):
        ln = 0; col = 0
        for i, ch in enumerate(code):
            if i >= nchars: break
            if ch == "\n": ln += 1; col = 0
            else: col += 1
        d.rectangle([x + col * cw + 2, y + ln * line_h + 6, x + col * cw + cw - 2, y + ln * line_h + line_h - 10], fill=YELLOW)

def code_box(d, x, y, w, h, filename):
    d.rounded_rectangle([x, y, x + w, y + h], 16, fill=DARK, outline=(40, 60, 95), width=2)
    for i, c in enumerate([(255, 92, 92), (255, 212, 59), (46, 204, 113)]):
        d.ellipse([x + 22 + i * 30, y + 18, x + 40 + i * 30, y + 36], fill=c)
    d.text((x + 130, y + 27), filename, font=FMR(22), fill=MUTED, anchor="lm")

# ---------- RENDERIZADORES DE CENA ----------
def r_title(d, t, dur, s):
    off = max(0.0, 40 * (1 - t / 0.8)) if t < 0.8 else 0.0
    y = 300 + off
    d.text((W // 2, y - 60), s["big"], font=FB(58), fill=YELLOW, anchor="mm")
    d.text((W // 2, y + 10), s["title"], font=FB(38), fill=TEXT, anchor="mm")
    d.text((W // 2, y + 70), s["sub"], font=FR(26), fill=MUTED, anchor="mm")
    r = 12 + 4 * ((t * 2) % 1)
    d.ellipse([W // 2 - r, y + 130 - r, W // 2 + r, y + 130 + r], fill=BLUE)

def r_bullets(d, t, dur, s):
    d.text((W // 2, 140), s["title"], font=FB(48), fill=TEXT, anchor="mm")
    y = 250
    for i, b in enumerate(s["items"]):
        if t > 0.5 + i * 0.7:
            d.rounded_rectangle([300, y, 980, y + 74], 14, fill=PANEL, outline=(40, 60, 95), width=2)
            d.rectangle([330, y + 24, 356, y + 50], fill=YELLOW)
            d.text((380, y + 37), b, font=FR(32), fill=TEXT, anchor="lm")
        y += 100

def r_code(d, t, dur, s):
    d.text((W // 2, 130), s["title"], font=FB(44), fill=TEXT, anchor="mm")
    code = s["code"]; lines = code.count("\n") + 1
    fs = 44 if lines <= 2 else 32; lh = 58 if lines <= 2 else 44
    bh = 110 + lines * lh
    code_box(d, 240, 190, 800, bh, s["file"])
    frac = min(1.0, t / (dur * 0.6)); n = int(frac * len(code))
    draw_code_typed(d, 280, 260, code, FMB(fs), n, cursor_on=(int(t * FPS) // 12) % 2 == 0, line_h=lh)
    d.text((W // 2, 190 + bh + 50), s["caption"], font=FR(28), fill=MUTED, anchor="mm")

def r_result(d, t, dur, s):
    d.text((W // 2, 120), s["title"], font=FB(44), fill=TEXT, anchor="mm")
    code = s["code"]; lines = code.count("\n") + 1
    fs = 40 if lines <= 1 else 30; lh = 56 if lines <= 1 else 42
    bh = 100 + lines * lh
    code_box(d, 240, 165, 800, bh, s["file"])
    draw_code_typed(d, 280, 235, code, FMB(fs), len(code), cursor_on=False, line_h=lh)
    ty = 165 + bh + 30
    d.rounded_rectangle([240, ty, 1040, ty + 150], 16, fill=(5, 8, 15), outline=(40, 60, 95), width=2)
    d.text((270, ty + 30), "Saída do programa:", font=FB(22), fill=MUTED, anchor="lm")
    out = s["output"]
    frac = max(0.0, min(1.0, (t - dur * 0.35) / (dur * 0.3))); n = int(frac * len(out))
    d.text((270, ty + 85), out[:n], font=FMB(38), fill=GREEN, anchor="lm")
    if frac >= 1.0:
        cx, cy, r = 960, ty + 85, 30
        d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=GREEN)
        d.text((cx, cy - 2), "✓", font=FB(36), fill=(10, 20, 14), anchor="mm")

def r_summary(d, t, dur, s):
    d.text((W // 2, 140), s["title"], font=FB(48), fill=TEXT, anchor="mm")
    y = 240
    for i, b in enumerate(s["items"]):
        if t > 0.4 + i * 0.6:
            d.ellipse([300, y, 352, y + 52], fill=GREEN)
            d.text((326, y + 24), "✓", font=FB(30), fill=(10, 20, 14), anchor="mm")
            d.text((380, y + 26), b, font=FR(34), fill=TEXT, anchor="lm")
        y += 95
    if t > 2.2:
        d.rounded_rectangle([W // 2 - 260, 560, W // 2 + 260, 620], 30, fill=YELLOW)
        d.text((W // 2, 590), s["pill"], font=FB(30), fill=(26, 26, 26), anchor="mm")

RENDER = {"title": r_title, "bullets": r_bullets, "code": r_code, "result": r_result, "summary": r_summary}

def build_lesson(prefix, out_name, label, scenes):
    total = len(scenes); scene_files = []
    for i, s in enumerate(scenes, start=1):
        audio = os.path.join(AUDIO, s.get("audio", f"{prefix}s{i}.mp3"))
        dur = mp3_dur(audio); nframes = int(dur * FPS)
        fdir = os.path.join(FRAMES_ROOT, f"{prefix}s{i}"); os.makedirs(fdir, exist_ok=True)
        print(f"  cena {i}/{total}: {dur:.1f}s, {nframes} frames", flush=True)
        fn = RENDER[s["type"]]
        for f in range(nframes):
            t = f / FPS
            img = BG.copy(); d = ImageDraw.Draw(img)
            topbar(d, label); fn(d, t, dur, s); dots(d, i - 1, total)
            fade(img, t, dur).save(os.path.join(fdir, f"frame{f:04d}.png"))
        scene_mp4 = os.path.join(FRAMES_ROOT, f"{prefix}s{i}.mp4")
        subprocess.run([FFMPEG, "-y", "-framerate", str(FPS), "-i", os.path.join(fdir, "frame%04d.png"),
                        "-i", audio, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-r", str(FPS),
                        "-c:a", "aac", "-b:a", "128k", "-shortest", scene_mp4], check=True, capture_output=True)
        scene_files.append(scene_mp4)
        if i == 1:
            Image.open(os.path.join(fdir, f"frame{min(24, nframes-1):04d}.png")).save(os.path.join(BASE, f"poster-{out_name}.jpg"), quality=88)
        shutil.rmtree(fdir)
    lst = os.path.join(FRAMES_ROOT, f"{prefix}-list.txt")
    with open(lst, "w") as fh:
        for sf in scene_files: fh.write(f"file '{sf}'\n")
    out = os.path.join(BASE, out_name)
    r = subprocess.run([FFMPEG, "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c", "copy", "-movflags", "+faststart", out], capture_output=True)
    if r.returncode != 0:
        subprocess.run([FFMPEG, "-y", "-f", "concat", "-safe", "0", "-i", lst, "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-movflags", "+faststart", out], check=True, capture_output=True)
    print(f"OK -> {out} ({os.path.getsize(out)//1024} KB)", flush=True)

# ---------- AULA 2: Variáveis ----------
AULA2 = [
    {"type":"title","big":"Aula 2","title":"Variáveis: guardar informações","sub":"com o seu professor de programação"},
    {"type":"bullets","title":"O que é uma variável?","items":["Variável = caixa com etiqueta","nome recebe o texto Maria","idade recebe o número 15"]},
    {"type":"code","title":"Vamos digitar o código","file":"variaveis.py","code":'nome = "Maria"\nidade = 15',"caption":"Texto entre aspas  •  Número sem aspas"},
    {"type":"result","audio":"a2s4.mp3","title":"Executando as variáveis","file":"variaveis.py","code":'nome = "Maria"\nidade = 15\nprint(nome)\nprint(idade)',"output":"Maria / 15"},
    {"type":"summary","audio":"a2s5.mp3","title":"Resumo da aula","items":["Texto = string","Número inteiro = int","Número com vírgula = float"],"pill":"Próxima aula: input!"},
]

AULA3 = [
 {"type":"bullets","title":"Entrada e decisões","items":["1. Perguntar e guardar","2. Converter em número","3. Comparar e responder"]},
 {"type":"code","title":"Recebendo dados","file":"entrada.py","code":'nome = input("Nome: ")\nprint("Olá", nome)\ntexto_idade = input("Idade: ")\nidade = int(texto_idade)',"caption":"input retorna texto; int converte para inteiro"},
 {"type":"code","title":"Uma condição","file":"entrada.py","code":'if idade >= 18:\n    print("Permitido")\nelse:\n    print("Bloqueado")',"caption":"Dois pontos e quatro espaços no bloco"},
 {"type":"result","title":"Teste o limite","file":"entrada.py","code":'idade = 18\nif idade >= 18:\n    print("Permitido")\nelse:\n    print("Bloqueado")',"output":"Permitido"},
 {"type":"summary","title":"O que aprendemos","items":["input: recebe texto","int: converte para inteiro","if / else: escolhe caminhos"],"pill":"Agora pratique os testes"},
 {"type":"result","title":"Previsão e depuração","file":"teste.py","code":'idade = 17\nprint(idade)\nif idade >= 18:\n    print("Permitido")\nelse:\n    print("Bloqueado")',"output":"17 / Bloqueado"},
 {"type":"code","title":"Aplicando em jogos","file":"vidas.py","code":'vidas = 3\nif vidas > 0:\n    print("Continuar")\nelse:\n    print("Fim de jogo")',"caption":"Desafio: libere uma fase com 100 pontos"},
]

if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser()
    parser.add_argument("lesson", choices=["2", "3"], default="2", nargs="?")
    args = parser.parse_args()
    scenes = AULA2 if args.lesson == "2" else AULA3
    build_lesson("a"+args.lesson, "aula"+args.lesson+".mp4", "AULA "+args.lesson, scenes)
