#!/usr/bin/env python3
"""
v3 — "Nino & Cida": animação pose-a-pose em 9 planos, com voz realista,
cortes secos entre poses (sem derretimento), trilha ambiente e campainha.
"""
import os, math, subprocess, json
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE = os.path.dirname(os.path.abspath(__file__))
FF = subprocess.run(["python3","-c","import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())"],
                    capture_output=True, text=True).stdout.strip()
W, H, FPS = 1080, 1920, 24
FONT = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

# ------------------------------------------------------------------ falas
LINES = [
  dict(id="nar1",  file="v3-nar1.mp3",  who="nar",  gap=0.55),
  dict(id="cida1", file="v3-cida1.mp3", who="cida", gap=0.30),
  dict(id="nino1", file="v3-nino1.mp3", who="nino", gap=0.28),
  dict(id="nino2", file="v3-nino2.mp3", who="nino", gap=0.30),
  dict(id="cida2", file="v3-cida2.mp3", who="cida", gap=0.30),
  dict(id="nino3", file="v3-nino3.mp3", who="nino", gap=0.30),
  dict(id="cida3", file="v3-cida3.mp3", who="cida", gap=0.30),
  dict(id="nino4", file="v3-nino4.mp3", who="nino", gap=0.45),
  dict(id="nar2",  file="v3-nar2.mp3",  who="nar",  gap=0.55),
]
TAIL = 0.7

# ------------------------------------------------------------------ planos falantes
SHOTS = {
  "ninoClose":  dict(base="assets/v3/nino-close.jpg",  open="assets/v3/nino-close-aberto.jpg",
                     blink="assets/v3/nino-close-pisca.jpg", who="nino",
                     box=(0.06,0.55,0.88,0.80), zoom=1.045, kind="close"),
  "ninoPerfil": dict(base="assets/v3/nino-perfil.jpg", open="assets/v3/nino-perfil-aberto.jpg",
                     blink=None, who="nino",
                     box=(0.16,0.60,0.80,0.86), zoom=1.035, kind="perfil"),
  "ninoFront":  dict(base="assets/nino-base.jpg", open="assets/v2/nino-boca-aberta.jpg",
                     open2="assets/v2/nino-boca-media.jpg", blink="assets/v2/nino-piscando.jpg",
                     who="nino", box=(0.15,0.48,0.90,0.72), zoom=1.03, kind="front"),
  "cidaClose":  dict(base="assets/v3/cida-close.jpg", open="assets/v3/cida-close-aberto.jpg",
                     blink=None, who="cida",
                     box=(0.20,0.45,0.82,0.72), zoom=1.04, kind="close"),
  "cidaLow":    dict(base="assets/v3/cida-baixo.jpg", open="assets/v3/cida-baixo-aberto.jpg",
                     blink=None, who="cida",
                     box=(0.20,0.45,0.84,0.74), zoom=1.035, kind="low"),
  "cidaFront":  dict(base="assets/cida-base.jpg", open="assets/v2/cida-boca-aberta.jpg",
                     open2="assets/v2/cida-boca-media.jpg", blink="assets/v2/cida-piscando.jpg",
                     who="cida", box=(0.22,0.48,0.78,0.70), zoom=1.03, kind="front"),
}
STILLS = {
  "estab": "assets/v3/estabelecendo.jpg",
  "forno": "assets/v3/insert-forno.jpg",
  "camp":  "assets/v3/insert-campainha.jpg",
  "cidoSorri": "assets/v3/cida-sorriso.jpg",
}
WORK = 1.45

def probe(p):
    o = subprocess.run([FF,"-hide_banner","-i",p,"-f","null","-"],capture_output=True,text=True).stderr
    t=o.split("time=")[-1].split()[0]; a,b,c=t.split(":"); return int(a)*3600+int(b)*60+float(c)

def envelope(p):
    raw = subprocess.run([FF,"-v","quiet","-i",p,"-ac","1","-ar","16000","-f","s16le","-"],
                         capture_output=True).stdout
    a=np.frombuffer(raw,dtype=np.int16).astype(np.float32)/32768.0
    hop=16000//FPS; n=len(a)//hop
    if n<2: return np.zeros(2,np.float32)
    e=np.array([np.sqrt(np.mean(a[i*hop:(i+1)*hop]**2)) for i in range(n)],np.float32)
    hi=np.percentile(e,90) or 1.0
    return np.clip(e/(hi*0.95),0,1.5)

def blur_mask(h,w,f=22):
    m=np.ones((h,w),np.float32); f=min(f,h//2,w//2)
    r=np.linspace(0,1,f)
    m[:f]*=r[:,None]; m[-f:]*=r[::-1][:,None]; m[:,:f]*=r[None,:]; m[:,-f:]*=r[::-1][None,:]
    return m[...,None]

class Slide:
    """um plano: base + poses, com crossfade suave entre poses"""
    def __init__(self, spec, size):
        self.w,self.h=size
        self.spec=spec
        self.imgs={}
        keys=["base"]+[k for k in ("open","open2","blink") if spec.get(k)]
        for k in keys:
            path=spec["base"] if k=="base" else spec[k]
            img=Image.open(os.path.join(HERE,path)).convert("RGB").resize(size,Image.LANCZOS)
            self.imgs[k]=np.asarray(img,dtype=np.float32)
        self.box=spec.get("box")
        self.masks={}
        if self.box:
            bw=int(self.w*(self.box[2]-self.box[0])); bh=int(self.h*(self.box[3]-self.box[1]))
        else:
            bw,bh=self.w,self.h
        self.masks_shape=(bh,bw)
        for k in keys:
            if k=="base": continue
            self.masks[k]=blur_mask(bh,bw, 26)
        self.kind=spec["kind"]
    def frame(self, t, env_val, blink, jit):
        b=self.imgs["base"]
        out=b
        if self.box:
            x0,y0,x1,y1=[int(self.w*self.box[0]),int(self.h*self.box[1]),
                         int(self.w*self.box[2]),int(self.h*self.box[3])]
            x1=x0+min(x1-x0, self.masks_shape[1]); y1=y0+min(y1-y0, self.masks_shape[0])
        else:
            x0,y0,x1,y1=0,0,self.w,self.h
        alpha,key=0.0,None
        if blink>0.35 and "blink" in self.imgs: key,alpha="blink",1.0
        elif env_val>0.16:
            if env_val>0.52 and "open" in self.imgs: key,alpha="open",1.0
            elif "open2" in self.imgs: key,alpha="open2",1.0
            elif "open" in self.imgs: key,alpha="open",min(1.0,env_val*1.6)
        if key:
            a=self.imgs[key][y0:y1,x0:x1]
            m=self.masks[key]*alpha
            reg=out[y0:y1,x0:x1]
            out=out.copy() if out is b else out
            out[y0:y1,x0:x1]=reg*(1-m)+a*m
        # jitter de câmera/corpo (micro-movimento vivo)
        dx,dy=jit
        out=np.roll(np.roll(out,int(dy),0),int(dx),1)
        return out

def build_audio(out_wav, timeline):
    """vozes + ambiente + campainha, tudo mixado por ffmpeg"""
    ins=[]; parts=[]; filt=[]
    idx=0
    # 1) ambiente: chiado leve de cozinha (ruído filtrado) do tamanho total
    total=timeline["total"]
    filt.append("anoisesrc=color=brown:amplitude=0.035:d=%f:s=44100,"
                "lowpass=f=700,highpass=f=90,tremolo=f=0.15:d=0.4,volume=1.0[amb]" % total)
    parts.append("[amb]"); nparts=1
    # 2) vozes posicionadas
    for ev in timeline["events"]:
        p=os.path.join(HERE,"assets","audio",ev["file"])
        ins.append(p)
        filt.append(f"[{idx}:a]aresample=44100,volume={ev.get('vol',1.0):.2f},"
                    f"adelay={int(ev['start']*1000)}|{int(ev['start']*1000)}[v{idx}]")
        parts.append(f"[v{idx}]"); nparts+=1; idx+=1
    # 3) campainha (dois toques) sintetizada
    filt.append(f"sine=frequency=1180:duration=0.16,volume=0.32,adelay={int(timeline['bell']*1000)}:all=1,"
                f"afade=t=out:st=0.12:d=0.04[bell1]")
    filt.append(f"sine=frequency=980:duration=0.22,volume=0.26,adelay={int((timeline['bell']+0.22)*1000)}:all=1,"
                f"afade=t=out:st=0.16:d=0.06[bell2]")
    parts += ["[bell1]","[bell2]"]; nparts+=2
    filt.append("".join(parts)+f"amix=inputs={nparts}:normalize=0,"
                "acompressor=threshold=0.12:ratio=3:attack=8:release=120,"
                "loudnorm=I=-16:TP=-1.5:LRA=11[aout]")
    cmd=[FF,"-y","-v","error"]
    for p in ins: cmd+=["-i",p]
    cmd+=["-filter_complex",";".join(filt),"-map","[aout]","-ar","44100","-ac","2",out_wav]
    subprocess.run(cmd,check=True)

CAPS = {}  # preenchido depois da timeline

def wrap(d,text,f,maxw):
    words,lines,cur=text.split(),[],""
    for w_ in words:
        t=(cur+" "+w_).strip()
        if d.textlength(t,font=f)<=maxw: cur=t
        else:
            if cur: lines.append(cur)
            cur=w_
    if cur: lines.append(cur)
    return lines

def draw_caption(img,text,name):
    d=ImageDraw.Draw(img,"RGBA")
    fl,fn=ImageFont.truetype(FONT,46),ImageFont.truetype(FONT,31)
    lines=wrap(d,text,fl,W-170)
    pad,lh=24,60; y=1512
    bw=max(d.textlength(l,font=fl) for l in lines)+pad*2
    bh=len(lines)*lh+pad*2
    box=Image.new("RGBA",(int(bw),int(bh)),(12,9,10,178))
    m=Image.new("L",(int(bw),int(bh)),0)
    ImageDraw.Draw(m).rounded_rectangle([0,0,bw-1,bh-1],20,fill=255)
    img.paste(box,(int((W-bw)/2),int(y)),m)
    d=ImageDraw.Draw(img)
    for i,l in enumerate(lines):
        lx=(W-d.textlength(l,font=fl))/2
        d.text((lx+2,y+pad+i*lh+2),l,font=fl,fill=(0,0,0))
        d.text((lx,y+pad+i*lh),l,font=fl,fill=(255,251,245))
    if name:
        tw=d.textlength(name,font=fn)+34
        nd=ImageDraw.Draw(img,"RGBA")
        nd.rounded_rectangle([60,y-56,60+tw,y-12],11,fill=(212,84,56,238))
        nd.text((76,y-48),name,font=fn,fill=(255,255,255))
    return img

def main():
    # ---------------- timeline
    t=0.0; events=[]
    for L in LINES:
        p=os.path.join(HERE,"assets","audio",L["file"])
        d=probe(p)
        events.append(dict(file=L["file"],who=L["who"],start=t,dur=d,id=L["id"]))
        t += d+L["gap"]
    total=t+TAIL
    print("total %.2fs"%(total))
    # campainha 0.5s antes da narração final
    lastnar=[e for e in events if e["id"]=="nar2"][0]
    bell=max(0.5,lastnar["start"]-0.65)
    tl=dict(total=total,events=events,bell=bell)

    # ---------------- legendas por fala
    TXT={
     "nar1":"Domingo, 9h47. Cozinha da Dona Cida.",
     "cida1":("Nino. Você não cresceu nada. Nada!", "DONA CIDA"),
     "nino1":("Não cresceu? A senhora tá olhando só a casca.", "NINO"),
     "nino2":("Eu cresci foi por dentro. O recheio é que sustenta.", "NINO"),
     "cida2":("Eu tô aqui desde as cinco da manhã. Eu vi tudo.", "DONA CIDA"),
     "nino3":("Todo mundo acha que pão de queijo bom é o que incha na forma.", "NINO"),
     "cida3":("A campainha tá tocando e você ainda tá aqui.", "DONA CIDA"),
     "nino4":("Se eu sair da mesa, quem segura o seu café?", "NINO"),
     "nar2":None,
    }

    # ---------------- plano de cortes gerado a partir dos tempos reais
    e={x["id"]:x for x in events}
    S=[]
    def push(kind,key,who,a,b): S.append((kind,key,who,max(0.0,a),b))

    n1=e["nar1"]; n2=e["nar2"]
    push("still","estab",None,0.0, max(2.2, n1["start"]+n1["dur"]*0.45))
    push("still","forno",None, max(2.2, n1["start"]+n1["dur"]*0.45), n1["start"]+n1["dur"]+0.28)

    MAP={
      "cida1":[("cidaLow",0.50),("cidaClose",0.50)],
      "nino1":[("ninoPerfil",0.48),("ninoClose",0.52)],
      "nino2":[("ninoFront",1.0)],
      "cida2":[("cidaFront",1.0)],
      "nino3":[("ninoPerfil",0.42),("ninoClose",0.58)],
      "cida3":[("cidaLow",0.50),("cidaClose",0.50)],
      "nino4":[("ninoFront",1.0)],
    }
    order=["cida1","nino1","nino2","cida2","nino3","cida3","nino4"]
    for idx_,lid in enumerate(order):
        ev=e[lid]; a=ev["start"]; d=ev["dur"]; who=ev["who"]
        # começa um pouco antes para o corte cair junto da fala
        a0=max(0.0,a-0.12)
        # estende até o começo da próxima fala (cobre as pausas)
        if idx_+1 < len(order):
            a1=e[order[idx_+1]]["start"]-0.12
        else:
            a1=n2["start"]-0.15
        spec=MAP[lid]
        tot=a1-a0
        cur=a0
        for i,(key,frac) in enumerate(spec):
            nxt = a1 if i==len(spec)-1 else cur+tot*frac
            push("shot",key,who,cur,nxt)
            cur=nxt
    # narração final: campainha + fecho
    a0=n2["start"]-0.15; a1=n2["start"]+n2["dur"]+TAIL
    mid=a0+(a1-a0)*0.34
    push("still","camp",None,a0,mid)
    push("still","cidoSorri",None,mid,a1)
    # garante cobertura até o fim
    S[-1]=(S[-1][0],S[-1][1],S[-1][2],S[-1][3],max(S[-1][4],total))
    S=[x for x in S if x[4]-x[3] > 0.05]

    # devolve tempos das legendas conforme a fala real
    for x in events:
        t0,t1=max(0,x["start"]-0.10), min(total, x["start"]+x["dur"]+0.10)
        CAPS[x["id"]]=(t0,t1)

    # ---------------- pré-carga de imagens
    size=(int(768*WORK), int(1376*WORK))
    slides={k:Slide(v,size) for k,v in SHOTS.items()}
    stills={k:np.asarray(Image.open(os.path.join(HERE,p)).convert("RGB").resize(size,Image.LANCZOS),np.float32)
            for k,p in STILLS.items()}

    # envelopes por fala
    envs={x["id"]:envelope(os.path.join(HERE,"assets","audio",x["file"])) for x in events}

    NF=int(total*FPS)+2
    rng=np.random.default_rng(3)
    # piscadas
    blinks={}
    for who in ("nino","cida"):
        ts=[]; x=1.0
        while x<total:
            ts.append(x); x+=2.0+float(rng.random())*2.4
        blinks[who]=ts

    wav=os.path.join(HERE,"out","v3.wav"); build_audio(wav,tl)
    mp4=os.path.join(HERE,"out","v3_master.mp4")
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
    r=np.sqrt(((xx-W/2)/(W/2))**2+((yy-H/2)/(H/2))**2)
    VIG=np.clip(1.0-0.34*np.clip((r-0.60)/0.8,0,1)**1.35,0,1)[...,None]
    GRAIN=[rng.normal(0,4.0,(H,W,1)).astype(np.float32) for _ in range(6)]

    p=subprocess.Popen([FF,"-y","-v","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}",
                        "-r",str(FPS),"-i","-","-i",wav,"-shortest","-c:v","libx264","-preset","medium",
                        "-crf","18","-pix_fmt","yuv420p","-c:a","aac","-b:a","192k",
                        "-movflags","+faststart",mp4],stdin=subprocess.PIPE)

    for i in range(NF):
        t=i/FPS
        # plano atual
        cur=None
        for s in S:
            if s[3] <= t < s[4]: cur=s; break
        if cur is None: cur=S[-1]
        kind,key,who,t0,t1 = cur[0],cur[1],cur[2],cur[3],cur[4]
        # fala ativa nesse plano
        active=None
        for x in events:
            if x["start"]-0.05 <= t < x["start"]+x["dur"]+0.05: active=x; break
        # envelope da fala ativa
        if active is not None:
            j=int((t-active["start"])*FPS)
            ev_val=float(envs[active["id"]][max(0,min(j,len(envs[active["id"]])-1))]) if j>=0 else 0.0
        else:
            ev_val=0.0
        blinking=any(abs(t-b)<0.05 for b in blinks.get(who or "nino",[]))
        jit=(math.sin(t*2.3)*1.2, math.cos(t*1.9)*1.0)

        if kind=="still":
            img=stills[key].copy()
            # ken burns: zoom lento
            prog=(t-t0)/max(0.01,(t1-t0))
            z=1.0+0.05*prog
            ch=size[1]/z; cw=ch*W/H
            cx=size[0]/2; cy=size[1]*(0.52+0.02*math.sin(t*0.5))
            x0=np.clip(cx-cw/2,0,size[0]-cw); y0=np.clip(cy-ch/2,0,size[1]-ch)
            im=Image.fromarray(np.clip(img,0,255).astype(np.uint8)).crop((x0,y0,x0+cw,y0+ch)).resize((W,H),Image.BICUBIC)
        else:
            sl=slides[key]
            speaking=(active is not None and active["who"]==who and active["id"]!="nar1" and active["id"]!="nar2")
            comp=sl.frame(t, ev_val if speaking else 0.0, 1.0 if blinking else 0.0, jit)
            z=sl.spec["zoom"]+0.02*math.sin(t*0.7)
            ch=size[1]/z; cw=ch*W/H
            cx=size[0]/2+math.sin(t*0.5)*size[0]*0.004
            cy=size[1]*0.5+math.cos(t*0.42)*size[1]*0.004
            x0=np.clip(cx-cw/2,0,size[0]-cw); y0=np.clip(cy-ch/2,0,size[1]-ch)
            im=Image.fromarray(np.clip(comp,0,255).astype(np.uint8)).crop((x0,y0,x0+cw,y0+ch)).resize((W,H),Image.BICUBIC)

        f32=np.asarray(im,np.float32)*VIG
        f32+=GRAIN[i%6]
        if t<0.45: f32*=t/0.45
        if t>total-0.55: f32*=max(0.0,(total-t)/0.55)
        img=Image.fromarray(np.clip(f32,0,255).astype(np.uint8))

        # legendas
        for x in events:
            a,b=CAPS[x["id"]]
            if a<=t<b:
                txt=TXT.get(x["id"])
                if txt:
                    if isinstance(txt,tuple): body,name=txt
                    else: body,name=txt,None
                    img=draw_caption(img,body,name)
                break

        p.stdin.write(np.asarray(img,np.uint8).tobytes())
        if i%96==0: print("  %d/%d"%(i,NF),flush=True)
    p.stdin.close(); p.wait()
    print("OK",mp4,os.path.getsize(mp4)//1024,"KB")
    json.dump(dict(total=total,events=[{k:v for k,v in e.items() if k!="dur"} for e in events],
                   bell=bell,planos=[[s[0],s[1],s[3],s[4]] for s in S]),
              open(os.path.join(HERE,"out","v3_plan.json"),"w"),ensure_ascii=False,indent=1)

if __name__=="__main__":
    main()
