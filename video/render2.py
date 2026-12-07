#!/usr/bin/env python3
"""
v2 — animação pose-a-pose com quadros desenhados (sem deformação de imagem).

Cada personagem tem poses reais (boca fechada/média/aberta, piscando, gestos).
O motor escolhe a pose a cada quadro pelo envelope do áudio, corta de uma para
outra em 2-4 quadros e movimenta a câmera. Resultado: animação de verdade.
"""
import os, math, subprocess, json
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FF = subprocess.run(["python3","-c","import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())"],
                    capture_output=True, text=True).stdout.strip()

W, H = 1080, 1920
FPS = 24
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

SPEECH = [("nar1.mp3",0.30),("nino1.mp3",0.45),("cida1.mp3",0.45),
          ("nino2.mp3",0.45),("nar2.mp3",0.55)]
TAIL = 0.55

POSES = {
  "nino": {
     "base":     "assets/nino-base.jpg",
     "medio":    "assets/v2/nino-boca-media.jpg",
     "aberto":   "assets/v2/nino-boca-aberta.jpg",
     "pisca":    "assets/v2/nino-piscando.jpg",
     "gesto":    "assets/v2/nino-gesto.jpg",
     "gesto2":   "assets/v2/nino-gesto2.jpg",
     "serinho":  "assets/v2/nino-serinho.jpg",
  },
  "cida": {
     "base":     "assets/cida-base.jpg",
     "medio":    "assets/v2/cida-boca-media.jpg",
     "aberto":   "assets/v2/cida-boca-aberta.jpg",
     "pisca":    "assets/v2/cida-piscando.jpg",
     "gesto":    "assets/v2/cida-gesto.jpg",
  },
}

F = 1.5
WORK_W = int(768*F); WORK_H = int(1376*F)

def load_poses(who):
    out = {}
    for k,p in POSES[who].items():
        im = Image.open(os.path.join(HERE,p)).convert("RGB").resize((WORK_W,WORK_H), Image.LANCZOS)
        out[k] = np.asarray(im, dtype=np.uint8)
    return out

def diff_box(a, b, pad=60):
    d = np.abs(a.astype(np.int16)-b.astype(np.int16)).max(axis=2)
    ys, xs = np.where(d > 6)
    if len(ys)==0: return None
    return (max(0,xs.min()-pad), max(0,ys.min()-pad), min(WORK_W,xs.max()+pad), min(WORK_H,ys.max()+pad))

def blur_mask(h, w, feather=26):
    """máscara retangular com bordas suaves (evita emenda dura no crossfade)"""
    m = np.ones((h,w), np.float32)
    f = min(feather, h//2, w//2)
    ramp = np.linspace(0,1,f)
    m[:f,:] *= ramp[:,None]; m[-f:,:] *= ramp[::-1][:,None]
    m[:,:f] *= ramp[None,:]; m[:,-f:] *= ramp[::-1][None,:]
    return m[...,None]

# ------------------------------------------------------------ áudio
def probe(p):
    o = subprocess.run([FF,"-hide_banner","-i",p,"-f","null","-"],capture_output=True,text=True).stderr
    t = o.split("time=")[-1].split()[0]; a,b,c = t.split(":")
    return int(a)*3600+int(b)*60+float(c)

def envelope(p):
    raw = subprocess.run([FF,"-v","quiet","-i",p,"-ac","1","-ar","16000","-f","s16le","-"],
                         capture_output=True).stdout
    a = np.frombuffer(raw,dtype=np.int16).astype(np.float32)/32768.0
    hop = 16000//FPS; n = len(a)//hop
    if n==0: return np.zeros(1,np.float32)
    e = np.array([np.sqrt(np.mean(a[i*hop:(i+1)*hop]**2)) for i in range(n)], dtype=np.float32)
    hi = np.percentile(e,92) or 1.0
    return np.clip(e/(hi*1.02),0,1.4)

def build_audio(out):
    ins, filt, parts = [], [], []
    idx = 0
    for i,(f,sil) in enumerate(SPEECH):
        filt.append(f"aevalsrc=0:d={sil}:s=44100[a{i}s]"); parts.append(f"[a{i}s]")
        filt.append(f"[{idx}:a]aresample=44100,volume=1.0[a{i}]"); parts.append(f"[a{i}]")
        ins.append(os.path.join(HERE,"assets","audio",f)); idx+=1
    filt.append(f"aevalsrc=0:d={TAIL}:s=44100[aend]"); parts.append("[aend]")
    filt.append("".join(parts)+f"concat=n={len(parts)}:v=0:a=1[v]")
    filt.append("[v]loudnorm=I=-16:TP=-1.5:LRA=11[o]")
    cmd=[FF,"-y","-v","error"]
    for p in ins: cmd+=["-i",p]
    cmd+=["-filter_complex",";".join(filt),"-map","[o]","-ar","44100","-ac","2",out]
    subprocess.run(cmd,check=True)

# ------------------------------------------------------------ legendas
rng_font = {}
def font(sz):
    if sz not in rng_font: rng_font[sz]=ImageFont.truetype(FONT,sz)
    return rng_font[sz]

CAPS = [
 (0.30,3.05,"Domingo, 9h47. Cozinha da Dona Cida.",None),
 (3.35,6.30,"A senhora tá olhando só a casca.","NINO"),
 (6.30,9.95,"Eu cresci foi por dentro.","NINO"),
 (10.25,14.10,"Você não cresceu nada desde a semana passada.","DONA CIDA"),
 (14.10,17.70,"E não me vem com história de recheio.","DONA CIDA"),
 (17.70,20.45,"Eu tô aqui desde as cinco da manhã. Eu vi tudo.","DONA CIDA"),
 (21.00,24.20,"Todo mundo acha que pão de queijo bom","NINO"),
 (24.20,27.00,"é o que incha na forma. Mas é o recheio que sustenta.","NINO"),
 (27.60,32.60,"A campainha tocou. E os dois fingiram que não estavam com fome.",None),
]

def draw_caption(img, text, name):
    d = ImageDraw.Draw(img,"RGBA")
    fl, fn = font(46), font(31)
    words, lines, cur = text.split(), [], ""
    for w_ in words:
        t=(cur+" "+w_).strip()
        if d.textlength(t,font=fl) <= W-160: cur=t
        else:
            if cur: lines.append(cur)
            cur=w_
    if cur: lines.append(cur)
    pad, lh = 24, 60
    bw = max(d.textlength(l,font=fl) for l in lines)+pad*2
    bh = len(lines)*lh+pad*2
    y  = 1520
    box = Image.new("RGBA",(int(bw),int(bh)),(12,9,10,180))
    m = Image.new("L",(int(bw),int(bh)),0)
    ImageDraw.Draw(m).rounded_rectangle([0,0,bw-1,bh-1],20,fill=255)
    img.paste(box,(int((W-bw)/2),int(y)),m)
    d = ImageDraw.Draw(img)
    for i,l in enumerate(lines):
        lx=(W-d.textlength(l,font=fl))/2
        d.text((lx+2,y+pad+i*lh+2),l,font=fl,fill=(0,0,0))
        d.text((lx,y+pad+i*lh),l,font=fl,fill=(255,251,245))
    if name:
        tw=d.textlength(name,font=fn)+32
        nx,ny=60,y-56
        nd=ImageDraw.Draw(img,"RGBA")
        nd.rounded_rectangle([nx,ny,nx+tw,ny+44],11,fill=(214,86,58,238))
        nd.text((nx+16,ny+8),name,font=fn,fill=(255,255,255))
    return img

# ------------------------------------------------------------ motor
def main():
    durs=[]; envs=[]
    for f,sil in SPEECH:
        p=os.path.join(HERE,"assets","audio",f)
        durs.append(probe(p)); envs.append(envelope(p))

    seg = []   # (t_ini, t_fim, arquivo_env, silêncio_antes)
    t=0.0
    for i,((f,sil),d) in enumerate(zip(SPEECH,durs)):
        seg.append((t+sil, t+sil+d, i))
        t += sil+d
    total = t+TAIL
    NF = int(total*FPS)+2

    # envelope global alinhado ao quadro
    env = np.zeros(NF,np.float32)
    for (a,b,i) in seg:
        ev = envs[i]; s0=int(a*FPS)
        n=min(len(ev), NF-s0)
        env[s0:s0+n]=np.maximum(env[s0:s0+n], ev[:n])

    P = {k: load_poses(k) for k in POSES}
    BOX = {}
    for who,d in P.items():
        for k,arr in d.items():
            BOX[(who,k)] = None if k=="base" else diff_box(d["base"],arr)
    MASKS = {}
    for (who,k),bx in BOX.items():
        if bx: MASKS[(who,k)] = blur_mask(bx[3]-bx[1], bx[2]-bx[0])

    # ------------------------------------------------ trilha de poses
    rng = np.random.default_rng(11)
    # piscadas: instantes fixos (independentes por personagem)
    blinks = {}
    for who in P:
        ts=[]; x=0.8+float(rng.random())
        while x < total:
            ts.append(x); x += 2.2 + float(rng.random())*2.6
        blinks[who]=ts
    # gestos: um por frase, no início
    gestures = {
      "nino": [(4.6,"gesto",0.75),(7.0,"gesto2",0.65),(21.6,"gesto",0.85),(24.5,"gesto2",0.7)],
      "cida": [(11.4,"gesto",0.9),(15.2,"gesto",0.7),(18.6,"gesto",0.8)],
    }
    # pose de escuta (Nino ofendido enquanto a Cida fala)
    listens = [("nino","serinho",13.2,1.1),("cida","gesto",27.9,1.4)]

    def mouth_level(e):
        if e < 0.16: return "base"
        if e < 0.46: return "medio"
        return "aberto"

    def pose_for(who, t, speaking):
        # piscada tem prioridade
        for bt in blinks[who]:
            if bt <= t < bt+0.11: return ("pisca", 1.0)
        for (w,g,t0,d) in gestures:
            if w==who and t0<=t<t0+d+0.12:
                # crossfade de 4 quadros na entrada e saída
                a = min(1.0,(t-t0)/0.16)
                b = 1.0 if t < t0+d else max(0.0,1-(t-(t0+d))/0.16)
                return (g, min(a,b))
        if speaking:
            lv = mouth_level(float(env[min(NF-1,int(t*FPS))]))
            if lv!="base":
                return (lv, 1.0)
        return ("base",1.0)

    def compose(who, t, speaking, bob):
        base = P[who]["base"]
        # micro-movimento de corpo: sobe/desce 1-3px
        dy = int(round(bob))
        out = base.copy()
        pose, alpha = pose_for(who,t,speaking)
        if pose!="base":
            bx = BOX[(who,pose)]
            if bx is None:
                out = (base*(1-alpha) + P[who][pose].astype(np.float32)*alpha).astype(np.uint8)
            else:
                x0,y0,x1,y1 = bx
                a = P[who][pose][y0:y1, x0:x1].astype(np.float32)
                b = base[y0:y1, x0:x1].astype(np.float32)
                m = MASKS[(who,pose)]*alpha
                out[y0:y1, x0:x1] = np.clip(b*(1-m)+a*m,0,255).astype(np.uint8)
        if dy:
            out = np.roll(out, dy, axis=0)
            if dy>0: out[:dy]=out[dy:dy+1]
            else: out[dy:]=out[dy-1:dy]
        return out

    # ------------------------------------------------ câmera por plano
    def camera(t):
        """retorna (img_compose, zoom, ox, oy)"""
        if t < 3.15:
            return "nino", 1.03 + 0.05*min(1,t/3.15), 0.0, 0.0
        if t < 10.10:
            return "nino", 1.05 + 0.035*math.sin((t-3.15)*0.5), 0.0, -0.01
        if t < 20.55:
            return "cida", 1.06 + 0.03*math.sin((t-10.1)*0.45), 0.0, -0.02
        if t < 21.35:
            return "nino", 1.02, 0.0, 0.0
        if t < 27.35:
            return "nino", 1.10 - 0.03*math.cos((t-21.35)*0.4), 0.0, 0.0
        return "cida", 1.04 + 0.02*math.sin((t-27.35)*0.6), 0.0, -0.01

    def who_speaks(t):
        for (a,b,i) in seg:
            if a <= t < b:
                return i  # índice da fala
        return None

    os.makedirs(os.path.join(HERE,"out"),exist_ok=True)
    wav = os.path.join(HERE,"out","v2.wav")
    build_audio(wav)
    mp4 = os.path.join(HERE,"out","v2_master.mp4")

    # grão e vinheta
    yy,xx = np.mgrid[0:H,0:W].astype(np.float32)
    r = np.sqrt(((xx-W/2)/(W/2))**2+((yy-H/2)/(H/2))**2)
    VIG = np.clip(1.0-0.30*np.clip((r-0.62)/0.8,0,1)**1.4,0,1)[...,None]
    grng = np.random.default_rng(5)
    GRAIN = [grng.normal(0,4.5,(H,W,1)).astype(np.float32) for _ in range(6)]

    p = subprocess.Popen([FF,"-y","-v","error","-f","rawvideo","-pix_fmt","rgb24",
                          "-s",f"{W}x{H}","-r",str(FPS),"-i","-","-i",wav,"-shortest",
                          "-c:v","libx264","-preset","medium","-crf","18","-pix_fmt","yuv420p",
                          "-c:a","aac","-b:a","192k","-movflags","+faststart",mp4],
                         stdin=subprocess.PIPE)

    for i in range(NF):
        t = i/FPS
        who, zoom, ox, oy = camera(t)
        spk = who_speaks(t)
        speaking_nino = spk in (1,3)          # falas do Nino
        speaking_cida = spk == 2
        if who=="nino": speaking = speaking_nino
        else: speaking = speaking_cida
        # se o personagem em cena está escutando, olha "parado" mas vivo (pisca/respira)
        bob = 1.6*math.sin(t*2.1) + 0.8*math.sin(t*5.3)
        comp = compose(who, t, speaking, bob)

        # recorte de câmera
        ch = WORK_H/zoom
        cw = ch*W/H
        cx = WORK_W/2 + ox*WORK_W + math.sin(t*0.6)*2
        cy = WORK_H/2 + oy*WORK_H + math.cos(t*0.45)*2
        x0 = np.clip(cx-cw/2, 0, WORK_W-cw)
        y0 = np.clip(cy-ch/2, 0, WORK_H-ch)
        img = Image.fromarray(comp).crop((x0,y0,x0+cw,y0+ch)).resize((W,H), Image.BICUBIC)

        f32 = np.asarray(img,dtype=np.float32)
        f32 *= VIG
        f32 += GRAIN[i%len(GRAIN)]
        # fade in/out
        if t<0.4: f32 *= t/0.4
        if t>total-0.5: f32 *= max(0.0,(total-t)/0.5)
        img = Image.fromarray(np.clip(f32,0,255).astype(np.uint8))

        for (a,b,txt,nm) in CAPS:
            if a<=t<b:
                img = draw_caption(img,txt,nm)
                break

        p.stdin.write(np.asarray(img,dtype=np.uint8).tobytes())
        if i%96==0: print("  %d/%d"%(i,NF),flush=True)
    p.stdin.close(); p.wait()
    print("OK",mp4,os.path.getsize(mp4)//1024,"KB")

if __name__=="__main__":
    main()
