#!/usr/bin/env python3
"""
Motor de animação de marionete em Python puro (PIL + numpy) -> mp4 via ffmpeg.

O que ele faz por quadro:
  - corta a cena em planos (close, médio, geral) com zoom/pan suave
  - abre e fecha a boca do personagem que está falando, sincronizado no áudio
  - pisca os olhos, balança o corpo, respira
  - aplica vinheta, grão de filme e legendas queimadas
"""
import os, sys, math, json, wave, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont, ImageFilter

HERE = os.path.dirname(os.path.abspath(__file__))
FF = subprocess.run(["python3","-c","import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())"],
                    capture_output=True, text=True).stdout.strip()

W, H = 1080, 1920
FPS = 24
SRC = os.path.join(HERE, "assets", "plano-geral.jpg")
FONT_BOLD = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

# ---------------------------------------------------------------- fonemas/tempo
SPEECH = [  # (arquivo, silêncio antes em s)
    ("nar1.mp3", 0.30),
    ("nino1.mp3", 0.50),
    ("cida1.mp3", 0.50),
    ("nino2.mp3", 0.50),
    ("nar2.mp3", 0.50),
]
TAIL = 0.50

# ---------------------------------------------------------------- âncoras (px da imagem 768x1376)
ANCHORS = {
    "nino_mouth": (300, 806), "nino_eyeL": (262, 757), "nino_eyeR": (316, 752),
    "cida_mouth": (466, 672), "cida_eyeL": (414, 611), "cida_eyeR": (487, 610),
}

def probe_dur(path):
    out = subprocess.run([FF,"-hide_banner","-i",path,"-f","null","-"], capture_output=True, text=True).stderr
    t = out.split("time=")[-1].split()[0]
    h,m,s = t.split(":")
    return int(h)*3600+int(m)*60+float(s)

# ---------------------------------------------------------------- envelope de fala
def speech_envelope(path, fps):
    """RMS -> envelope 0..1 por quadro, suavizado (aproxima abertura de boca)."""
    raw = subprocess.run([FF,"-v","quiet","-i",path,"-ac","1","-ar","16000","-f","s16le","-"],
                         capture_output=True).stdout
    a = np.frombuffer(raw, dtype=np.int16).astype(np.float32)/32768.0
    hop = 16000//fps
    n = len(a)//hop
    env = np.array([np.sqrt(np.mean(a[i*hop:(i+1)*hop]**2)) for i in range(n)])
    if len(env)==0: return env
    # normalizar por percentil alto
    hi = np.percentile(env, 92) or 1.0
    env = np.clip(env/(hi*1.05), 0, 1.2)
    # curva de resposta: fala comum fica ~0.5; picos abrem mais
    env = np.power(env, 0.65)
    # ataque/relaxamento assimétricos (boca abre rápido, fecha devagar)
    sm = np.zeros_like(env); cur = 0.0
    for i,v in enumerate(env):
        cur = v if v > cur else cur*0.55 + v*0.45
        sm[i] = cur
    return sm

# ---------------------------------------------------------------- preparo de imagem
base = Image.open(SRC).convert("RGB")
F = 1400/base.width                     # upscale de trabalho
bw, bh = base.width, base.height
work = base.resize((int(bw*F), int(bh*F)), Image.LANCZOS)
WORK_W, WORK_H = work.size
A = {k:(v[0]*F, v[1]*F) for k,v in ANCHORS.items()}

# vinheta e grão pré-computados
yy, xx = np.mgrid[0:H, 0:W].astype(np.float32)
cxn, cyn = W/2, H/2
r = np.sqrt(((xx-cxn)/cxn)**2 + ((yy-cyn)/cyn)**2)
VIG = np.clip(1.0 - 0.38*np.clip((r-0.55)/0.85, 0, 1)**1.5, 0, 1)[...,None]

rng = np.random.default_rng(7)
GRAIN = [ (rng.normal(0, 6.0, (H, W, 1))).astype(np.float32) for _ in range(6) ]

# ---------------------------------------------------------------- utilidades de desenho
def font(sz): return ImageFont.truetype(FONT_BOLD, sz)

F_LEG   = font(46)
F_NAME  = font(31)
F_TITLE = font(96)
F_SMALL = font(27)
F_HUGE  = font(70)

def text_w(d, s, f): return d.textlength(s, font=f)

def wrap(d, s, f, maxw):
    words, lines, cur = s.split(), [], ""
    for w_ in words:
        t = (cur+" "+w_).strip()
        if text_w(d,t,f) <= maxw: cur = t
        else:
            if cur: lines.append(cur)
            cur = w_
    if cur: lines.append(cur)
    return lines

def draw_caption(img, text, name=None, y=1500):
    """Legenda queimada: caixa escura translúcida + texto."""
    d = ImageDraw.Draw(img, "RGBA")
    lines = wrap(d, text, F_LEG, W-140)
    pad, lh = 26, 62
    bw_ = max(text_w(d,l, F_LEG) for l in lines) + pad*2
    bh_ = len(lines)*lh + pad*2
    x0 = (W-bw_)/2
    box = Image.new("RGBA",(int(bw_),int(bh_)),(10,8,12,175))
    m = Image.new("L",(int(bw_),int(bh_)),0)
    ImageDraw.Draw(m).rounded_rectangle([0,0,bw_-1,bh_-1],22,fill=255)
    img.paste(box,(int(x0),int(y)),m)
    d = ImageDraw.Draw(img)
    for i,l in enumerate(lines):
        lx = (W-text_w(d,l,F_LEG))/2
        d.text((lx+2, y+pad+i*lh+2), l, font=F_LEG, fill=(0,0,0))
        d.text((lx, y+pad+i*lh), l, font=F_LEG, fill=(255,252,246))
    if name:
        nd = ImageDraw.Draw(img,"RGBA")
        tw = text_w(nd,name,F_NAME)+34
        nx, ny = 60, y-58
        nd.rounded_rectangle([nx,ny,nx+tw,ny+46],12,fill=(217,90,60,235))
        nd.text((nx+17,ny+8), name, font=F_NAME, fill=(255,255,255))
    return img

# ---------------------------------------------------------------- deformações
def _row_warp(region, cy_local, k):
    """comprime/expande verticalmente as linhas em torno de cy_local (k>1 = abre)."""
    h, w = region.shape[0], region.shape[1]
    ys = np.arange(h, dtype=np.float32)
    src = cy_local + (ys-cy_local)/k
    src = np.clip(src, 0, h-1)
    i0 = np.floor(src).astype(np.int32); i1 = np.minimum(i0+1, h-1)
    fr = (src-i0)[:,None,None]
    return (region[i0]*(1-fr) + region[i1]*fr).astype(np.uint8)

def _soft_mask(h, w, cx, cy, rx, ry, feather=0.35):
    my, mx = np.mgrid[0:h, 0:w].astype(np.float32)
    d = np.sqrt(((mx-cx)/rx)**2 + ((my-cy)/ry)**2)
    return np.clip((1.0-d)/feather, 0, 1)

def open_mouth(frame, center, open_amt, size=(230,150)):
    """Abre a boca: estica a região para baixo + escurece o interior (borda suave)."""
    cx, cy = int(center[0]), int(center[1])
    hw, hh = size[0]//2, size[1]//2
    x0,y0,x1,y1 = cx-hw, cy-hh, cx+hw, cy+hh
    x0,y0 = max(x0,0), max(y0,0); x1,y1 = min(x1,W), min(y1,H)
    if x1-x0<12 or y1-y0<12: return frame
    reg = frame[y0:y1, x0:x1].astype(np.float32)
    k = 1.0 + 0.55*open_amt
    warped = _row_warp(frame[y0:y1, x0:x1].copy(), (cy-y0), k).astype(np.float32)
    # máscara elíptica suave -> sem emenda quadrada
    m = _soft_mask(y1-y0, x1-x0, cx-x0, cy-y0, hw*0.92, hh*0.80)[...,None]
    blend = reg*(1-m) + warped*m

    if open_amt > 0.05:
        # interior da boca: elipse escura que cresce com a fala
        rx2, ry2 = 52.0, 8.0 + 34.0*open_amt
        inner = _soft_mask(y1-y0, x1-x0, cx-x0, cy-y0+ry2*0.45, rx2, ry2, 0.55)[...,None]
        dark = np.array([26.0, 10.0, 12.0], np.float32)
        blend = blend*(1-inner*0.82) + dark*inner*0.82

    frame[y0:y1, x0:x1] = np.clip(blend,0,255).astype(np.uint8)
    return frame

def blink(frame, eyeL, eyeR, amt):
    """Fecha os olhos: comprime verticalmente em torno de cada centro."""
    if amt < 0.02: return frame
    for (cx,cy) in (eyeL, eyeR):
        hw, hh = 52, 42
        x0,y0,x1,y1 = int(cx-hw), int(cy-hh), int(cx+hw), int(cy+hh)
        x0,y0 = max(x0,0), max(y0,0); x1,y1 = min(x1,W), min(y1,H)
        if x1-x0<8 or y1-y0<8: continue
        reg = frame[y0:y1, x0:x1].astype(np.float32)
        k = 1.0 - 0.86*amt
        warped = _row_warp(frame[y0:y1, x0:x1].copy(), (cy-y0), max(k,0.12)).astype(np.float32)
        m = _soft_mask(y1-y0, x1-x0, cx-x0, cy-y0, hw*1.05, hh*1.15, 0.45)[...,None]
        frame[y0:y1, x0:x1] = np.clip(reg*(1-m)+warped*m,0,255).astype(np.uint8)
    return frame

# ---------------------------------------------------------------- composição de planos
def shot_rect(name, t, dur, bob=(0,0)):
    """retângulo de corte no espaço de trabalho (WORK_W x WORK_H)"""
    def rect(cx, cy, scale):
        h = WORK_H/scale
        w = h*(W/H)
        return (cx-w/2+bob[0], cy-h/2+bob[1], cx+w/2, cy+h/2)
    if name=="geral":
        # enquadra os dois: centro entre os personagens
        return rect(WORK_W*0.56, WORK_H*0.60, 1.02)
    if name=="nino":
        return rect(A["nino_mouth"][0]+WORK_W*0.02, A["nino_mouth"][1]-WORK_H*0.06, 2.05)
    if name=="cida":
        return rect(A["cida_mouth"][0]-WORK_W*0.01, A["cida_mouth"][1]-WORK_H*0.10, 1.85)
    if name=="dois":
        return rect(WORK_W*0.56, WORK_H*0.63, 1.36)
    return rect(WORK_W*0.56, WORK_H*0.60, 1.02)

def render_frame(t, env, ridx):
    # -------- escolha do plano
    if   t < 3.67:  shot, who = "geral", None
    elif t < 10.57: shot, who = "dois",  "nino"
    elif t < 21.07: shot, who = "cida",  "cida"
    elif t < 27.64: shot, who = "nino",  "nino"
    elif t < 29.20: shot, who = "cida",  None
    else:           shot, who = "geral", None

    # movimento de câmera: zoom lento + respiração
    ph = t*0.55
    bob = (math.sin(ph)*4, math.cos(ph*0.8)*5)
    x0,y0,x1,y1 = shot_rect(shot, t, 1.0, bob)

    # leve drift de zoom por plano
    z = 1.0 + 0.045*math.sin(t*0.35 + {"geral":0,"dois":1.1,"nino":2.0,"cida":3.0}.get(shot,0))
    cxm, cym = (x0+x1)/2, (y0+y1)/2
    hw, hh = (x1-x0)/2/z, (y1-y0)/2/z
    x0,y0,x1,y1 = cxm-hw, cym-hh, cxm+hw, cym+hh
    # limitar ao quadro
    k = WORK_W/(x1-x0)
    if x1-x0 < WORK_W: pass
    x0 = max(0, min(x0, WORK_W-(x1-x0)))
    y0 = max(0, min(y0, WORK_H-(y1-y0)))
    crop = work.crop((x0, y0, x0+(x1-x0), y0+(y1-y0))).resize((W,H), Image.BICUBIC)
    frame = np.array(crop)

    # mapear âncoras para o quadro de saída
    sx, sy = W/(x1-x0), H/(y1-y0)
    def to_out(p): return (p[0]-x0)*sx, (p[1]-y0)*sy

    # respiração: sobe/desce 1-2 px
    if shot in ("nino","cida"):
        pass

    # -------- boca
    amt = float(env[ridx])
    if who == "nino":
        frame = open_mouth(frame, to_out(A["nino_mouth"]), amt*(1.0 if shot=="nino" else 0.8))
    elif who == "cida":
        frame = open_mouth(frame, to_out(A["cida_mouth"]), amt*(0.9 if shot=="cida" else 0.7),
                           size=(250,165))

    # -------- piscadas (ambos, ritmos diferentes)
    def blink_amt(seed, period, dur_bl):
        u = (t*seed) % period
        if u < dur_bl:  # fechando/abrindo
            return math.sin(math.pi*u/dur_bl)
        return 0.0
    frame = blink(frame, to_out(A["nino_eyeL"]), to_out(A["nino_eyeR"]),
                  max(blink_amt(1.0, 3.6, 0.16), blink_amt(1.0, 7.9, 0.14)))
    frame = blink(frame, to_out(A["cida_eyeL"]), to_out(A["cida_eyeR"]),
                  max(blink_amt(1.0, 4.3, 0.15), blink_amt(1.0, 9.1, 0.20)))

    # -------- pós: vinheta + grão
    f32 = frame.astype(np.float32)
    f32 *= VIG
    f32 += GRAIN[ridx % len(GRAIN)]
    frame = np.clip(f32, 0, 255).astype(np.uint8)
    img = Image.fromarray(frame)
    return img

# ---------------------------------------------------------------- legendas por plano
CAPS = [
    (0.30, 3.10, "Domingo, 9h47. Cozinha da Dona Cida.", None),
    (3.80, 6.60, "A senhora tá olhando só a casca.", "NINO"),
    (6.60, 9.90, "Eu cresci foi por dentro.", "NINO"),
    (10.90, 14.30, "Você não cresceu nada desde a semana passada.", "DONA CIDA"),
    (14.30, 18.00, "E não me vem com história de recheio.", "DONA CIDA"),
    (18.00, 21.00, "Eu tô aqui desde as cinco da manhã. Eu vi tudo.", "DONA CIDA"),
    (21.70, 24.60, "Todo mundo acha que pão de queijo bom", "NINO"),
    (24.60, 27.50, "é o que incha na forma. Mas é o recheio que sustenta.", "NINO"),
    (29.80, 33.30, "A campainha tocou. E os dois fingiram que não estavam com fome.", None),
]

# ---------------------------------------------------------------- áudio
def build_audio(out):
    ins, filt, parts = [], [], []
    idx = 0
    for i,(f,sil) in enumerate(SPEECH):
        if sil > 0:
            filt.append(f"aevalsrc=0:d={sil}:s=44100[a{i}_s]")
            parts.append(f"[a{i}_s]"); ins.append(None)
        filt.append(f"[{idx}:a]aresample=44100,volume=1.0[a{i}]")
        parts.append(f"[a{i}]"); ins.append(os.path.join(HERE,"assets","audio",f)); idx += 1
    filt.append(f"aevalsrc=0:d={TAIL}:s=44100[aend]"); parts.append("[aend]")
    n = len(parts)
    filt.append("".join(parts)+f"concat=n={n}:v=0:a=1[voice]")
    filt.append("[voice]loudnorm=I=-16:TP=-1.5:LRA=11[aout]")
    cmd = [FF,"-y","-v","error"]
    for p in ins:
        if p: cmd += ["-i",p]
    cmd += ["-filter_complex",";".join(filt),"-map","[aout]","-ar","44100","-ac","2", out]
    subprocess.run(cmd, check=True)

# ---------------------------------------------------------------- main
def main():
    durs = []
    envs = []
    for f,sil in SPEECH:
        p = os.path.join(HERE,"assets","audio",f)
        d = probe_dur(p)
        durs.append(d)
        envs.append(speech_envelope(p, FPS))

    # monta envelope global e agenda
    total = sum(sil+d for (_,sil),d in zip(SPEECH,durs)) + TAIL
    nframes = int(total*FPS)+2
    env = np.zeros(nframes, np.float32)
    t = 0.0
    for i,((f,sil),d,ev) in enumerate(zip(SPEECH,durs,envs)):
        t += sil
        start = int(t*FPS)
        end = min(start+len(ev), nframes)
        seg = ev[:end-start]
        env[start:end] = np.maximum(env[start:end], seg)
        t += d
    print("duração total: %.2fs | %d quadros" % (total, nframes))

    os.makedirs(os.path.join(HERE,"out"), exist_ok=True)
    mp4 = os.path.join(HERE,"out","piloto_sem_audio.mp4")
    wav = os.path.join(HERE,"out","trilha.wav")
    build_audio(wav)

    p = subprocess.Popen([FF,"-y","-v","error","-f","rawvideo","-pix_fmt","rgb24",
                          "-s",f"{W}x{H}","-r",str(FPS),"-i","-",
                          "-i",wav,"-shortest",
                          "-c:v","libx264","-preset","medium","-crf","19",
                          "-pix_fmt","yuv420p","-c:a","aac","-b:a","192k",
                          "-movflags","+faststart", mp4],
                         stdin=subprocess.PIPE)
    for i in range(nframes):
        t = i/FPS
        img = render_frame(t, env, i)
        # legendas
        for (a,b,txt,name) in CAPS:
            if a <= t < b:
                img = draw_caption(img, txt, name)
        # abertura / fechamento
        arr = np.array(img).astype(np.float32)
        fade = 1.0
        if t < 0.35: fade = t/0.35
        if t > total-0.55: fade = max(0.0,(total-t)/0.55)
        if fade < 1.0: arr *= fade
        p.stdin.write(np.clip(arr,0,255).astype(np.uint8).tobytes())
        if i % 48 == 0: print("  quadro %d/%d" % (i,nframes), flush=True)
    p.stdin.close(); p.wait()
    print("OK ->", mp4, os.path.getsize(mp4)//1024, "KB")

if __name__ == "__main__":
    main()
