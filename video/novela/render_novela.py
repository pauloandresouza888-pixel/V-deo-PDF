#!/usr/bin/env python3
"""
Novelinha de legumes — estilo "export_1796674465503.mov"

Scenes (cinematic 3D renders) + dublagem de novela + legendas grandes estilo
TikTok + trilha dramática + câmera com ken burns e micro-tremida "na mão".
"""
import os, math, subprocess, json
import numpy as np
from PIL import Image, ImageDraw, ImageFont

HERE=os.path.dirname(os.path.abspath(__file__))
FF=subprocess.run(["python3","-c","import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())"],
                  capture_output=True,text=True).stdout.strip()
W,H,FPS=1080,1920,30
FONT="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

ROWS=[
 # (áudio, quem, texto das legendas, cenas) — cenas dividem o tempo da fala
 dict(a="a01-bia.mp3", who="BIA",
      text="Doze anos, Juca. Doze anos de almoço na mesa, de roupa lavada, de café na hora. E ontem eu descobri que o meu marido e a minha irmã assinaram o divórcio antes de mim. A minha irmã, gente. A minha irmã.",
      scenes=["c1-cozinha","c3-juca","c4-choro"]),
 dict(a="a02-alan.mp3", who="ALAN",
      text="Calma, Bia. Antes de você começar o escândalo, assina. Esse documento aqui é só uma transferência. A casa, a poupança, o restaurante. Tudo no nome do seu marido, como sempre foi.",
      scenes=["c2-alan"]),
 dict(a="a03-juca.mp3", who="JUCA",
      text="Não é o que você tá pensando, Bia. É que a gente se reaproximou, sabe? E a Aline entende de dinheiro, entende de negócio. Você entende de panela. Cada um no seu lugar.",
      scenes=["c3-juca"]),
 dict(a="a04-aline.mp3", who="ALINE",
      text="Ah, Bia. Não faz essa cara. Eu só peguei o que você não teve coragem de olhar: o seu marido, a sua casa e o restaurante. Você ficou com a cozinha. Eu fiquei com tudo.",
      scenes=["c3-juca","c4-choro"]),
 dict(a="a05-cartorio.mp3", who="CARTÓRIO",
      text="Assina aqui, dona Bia. É a separação de bens. Mas tem uma cláusula: o testamento da sua avó. A senhora é a única herdeira. E o senhor… o senhor não sabia.",
      scenes=["c5-cartorio"]),
 dict(a="a06-bia.mp3", who="BIA",
      text="Divórcio? Não. Hoje não é dia de assinar papel. Hoje é dia de descobrir quem é que manda nesse cartório. E você, Alan, vai querer ler o testamento antes de falar comigo de novo.",
      scenes=["c5-cartorio","c6-herdeira"]),
 dict(a="a07-nar.mp3", who=None,
      text="Doze anos cozinhando para dois. Um dia, uma folha de papel. E a cozinheira descobriu que tinha herdado a cozinha inteira.",
      scenes=["c6-herdeira","c7-choque"]),
]
TITLE=1.7
GAP=0.28
TAIL=1.6

def probe(p):
    o=subprocess.run([FF,"-hide_banner","-i",p,"-f","null","-"],capture_output=True,text=True).stderr
    t=o.split("time=")[-1].split()[0]; a,b,c=t.split(":"); return int(a)*3600+int(b)*60+float(c)

def chunks(text, dur, maxchars=62):
    """quebra a fala em blocos de legenda proporcionais ao tamanho"""
    import re
    parts=[p.strip() for p in re.split(r'(?<=[\.\!\?…])\s+', text) if p.strip()]
    out=[]
    for p in parts:
        while len(p)>maxchars:
            cut=p.rfind(' ',0,maxchars)
            if cut<20: cut=maxchars
            out.append(p[:cut].strip()); p=p[cut:].strip()
        if p: out.append(p)
    tot=sum(len(x) for x in out) or 1
    t=0.0; res=[]
    for x in out:
        d=dur*len(x)/tot
        res.append((t,t+d,x)); t+=d
    return res

CAPTIONS=[]

def build_plan():
    t=TITLE; lines=[]
    for r in ROWS:
        d=probe(os.path.join(HERE,r["a"]))
        lines.append((r,d,t)); t+=d+GAP
    total=t+TAIL
    S=[]  # (img, t0, t1, zoomdir, panx, pany)
    S.append(("c1-cozinha",0.0,TITLE,1,0.0,0.0))
    for r,d,t0 in lines:
        n=len(r["scenes"]); per=d/n
        for i,sc in enumerate(r["scenes"]):
            S.append((sc, t0+i*per, t0+(i+1)*per, 1 if i%2==0 else -1,
                      (0.012 if i%2 else -0.012), (0.008 if i%3 else -0.008)))
        for (a,b,txt) in chunks(r["text"], d):
            CAPTIONS.append((t0+a+0.10, t0+b+0.10, txt, r["who"]))
    return total, S

def build_audio(out, lines, total):
    ins=[]; parts=[]; filt=[]; idx=0
    # trilha: pad dramático (Am) + corda grave + sopro
    filt.append(f"sine=frequency=110:sample_rate=44100:duration={total},tremolo=f=0.12:d=0.55,volume=0.055[pad1]")
    filt.append(f"sine=frequency=164.81:sample_rate=44100:duration={total},tremolo=f=0.10:d=0.45,volume=0.032[pad2]")
    filt.append(f"sine=frequency=220:sample_rate=44100:duration={total},tremolo=f=0.11:d=0.4,volume=0.018[pad3]")
    filt.append(f"anoisesrc=color=brown:amplitude=0.02:duration={total}:sample_rate=44100,lowpass=f=500[air]")
    parts+=["[pad1]","[pad2]","[pad3]","[air]"]; n=4
    for (r,d,t0) in lines:
        p=os.path.join(HERE,r["a"]); ins.append(p)
        filt.append(f"[{idx}:a]aresample=44100,volume=1.0,adelay={int(t0*1000)}|{int(t0*1000)}[v{idx}]")
        parts.append(f"[v{idx}]"); n+=1; idx+=1
    filt.append("".join(parts)+f"amix=inputs={n}:normalize=0,"
                "acompressor=threshold=0.1:ratio=3:attack=8:release=140,"
                "loudnorm=I=-15:TP=-1.5:LRA=11[aout]")
    cmd=[FF,"-y","-v","error"]
    for p in ins: cmd+=["-i",p]
    cmd+=["-f","lavfi","-i","anullsrc=r=44100:cl=stereo"]
    cmd+=["-filter_complex",";".join(filt),"-map","[aout]","-ar","44100","-ac","2",out]
    subprocess.run(cmd,check=True)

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

F_LEG=ImageFont.truetype(FONT,58)
F_WHO=ImageFont.truetype(FONT,30)
F_TIT=ImageFont.truetype(FONT,74)
F_SUB=ImageFont.truetype(FONT,34)

def draw_caption(img,text,who):
    d=ImageDraw.Draw(img)
    lines=wrap(d,text,F_LEG,W-150)
    lh=72; y=1470
    for i,l in enumerate(lines):
        lx=(W-d.textlength(l,font=F_LEG))/2
        yy=y+i*lh
        d.text((lx,yy),l,font=F_LEG,fill=(0,0,0),stroke_width=8,stroke_fill=(0,0,0))
        d.text((lx,yy),l,font=F_LEG,fill=(255,255,255),stroke_width=2,stroke_fill=(0,0,0))
    if who:
        tw=d.textlength(who,font=F_WHO)
        d.rectangle([0,1290,W,1340],fill=(0,0,0))
        d.text(((W-tw)/2,1296),who,font=F_WHO,fill=(255,214,90))
    return img

def draw_title(img):
    d=ImageDraw.Draw(img,"RGBA")
    d.rectangle([0,760,W,1230],fill=(0,0,0,150))
    a="A HERDEIRA"; b="DA PANELA"
    for i,txt in enumerate((a,b)):
        tw=d.textlength(txt,font=F_TIT)
        d.text(((W-tw)/2,800+i*92),txt,font=F_TIT,fill=(255,222,120),
               stroke_width=6,stroke_fill=(0,0,0))
    s="parte 1 · a cozinheira"
    tw=d.textlength(s,font=F_SUB)
    d.text(((W-tw)/2,1030),s,font=F_SUB,fill=(255,255,255),stroke_width=3,stroke_fill=(0,0,0))
    return img

def main():
    total,S=build_plan()
    print("total %.2fs | %d cenas | %d legendas"%(total,len(S),len(CAPTIONS)))
    lines=[(r,probe(os.path.join(HERE,r["a"])),t0) for r,_,t0 in
           [(r,d,t) for (r,d,t) in [(x[0],x[1],x[2]) for x in []]]] if False else None
    # reconstrói tempos (mesma lógica de build_plan)
    t=TITLE; lines=[]
    for r in ROWS:
        d=probe(os.path.join(HERE,r["a"])); lines.append((r,d,t)); t+=d+GAP

    imgs={}
    for sc in set([s[0] for s in S]):
        im=Image.open(os.path.join(HERE,sc+".jpg")).convert("RGB")
        imgs[sc]=np.asarray(im.resize((int(768*1.6),int(1376*1.6)),Image.LANCZOS),np.float32)
    IW,IH=list(imgs.values())[0].shape[1],list(imgs.values())[0].shape[0]

    wav=os.path.join(HERE,"../out","novela.wav")
    build_audio(wav,lines,total)
    mp4=os.path.join(HERE,"../out","novela_master.mp4")
    yy,xx=np.mgrid[0:H,0:W].astype(np.float32)
    r=np.sqrt(((xx-W/2)/(W/2))**2+((yy-H/2)/(H/2))**2)
    VIG=np.clip(1.0-0.42*np.clip((r-0.52)/0.85,0,1)**1.2,0,1)[...,None]
    rng=np.random.default_rng(9)
    GRAIN=[rng.normal(0,3.2,(H,W,1)).astype(np.float32) for _ in range(6)]

    p=subprocess.Popen([FF,"-y","-v","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}",
                        "-r",str(FPS),"-i","-","-i",wav,"-shortest","-c:v","libx264","-preset","medium",
                        "-crf","19","-pix_fmt","yuv420p","-c:a","aac","-b:a","160k",
                        "-movflags","+faststart",mp4],stdin=subprocess.PIPE)

    NF=int(total*FPS)+2
    for i in range(NF):
        t=i/FPS
        cur=None; prev=None
        for k,s in enumerate(S):
            if s[1]<=t<s[2]: cur=s; prev=S[k-1] if k>0 else None; break
        if cur is None: cur=S[-1]; prev=S[-2]
        sc,t0,t1,dirz,px,py=cur
        prog=(t-t0)/max(0.01,(t1-t0))

        def render_scene(scene,t0,t1,prog,dirz,px,py):
            z=1.02+0.09*(prog if dirz>0 else 1-prog)
            im=imgs[scene]; ch=IH/z; cw=ch*W/H
            # micro-tremida de câmera na mão
            shake=(math.sin(t*3.1)*0.6, math.cos(t*2.7)*0.5)
            cx=IW/2 + px*IW*prog*dirz + shake[0]
            cy=IH*0.50 + py*IH*prog*dirz + shake[1]
            cw=min(cw,IW); ch=min(ch,IH)
            x0=float(np.clip(cx-cw/2,0,IW-cw)); y0=float(np.clip(cy-ch/2,0,IH-ch))
            x1=min(IW, x0+cw); y1=min(IH, y0+ch)
            if x1-x0<8 or y1-y0<8:
                x0,y0,x1,y1=0,0,IW,IH
            out=Image.fromarray(np.clip(im,0,255).astype(np.uint8)).crop((int(x0),int(y0),int(x1),int(y1))).resize((W,H),Image.BICUBIC)
            return np.asarray(out,np.float32)

        f=render_scene(sc,t0,t1,prog,dirz,px,py)
        # crossfade de 0.4s no início da cena
        FADE=0.40
        if prev is not None and (t-t0)<FADE:
            k=(t-t0)/FADE
            pr=render_scene(prev[0],prev[1],prev[2],min(1.0,(t-prev[1])/max(0.01,prev[2]-prev[1])),prev[3],prev[4],prev[5])
            f=pr*(1-k)+f*k

        f*=VIG; f+=GRAIN[i%6]
        if t<0.35: f*=t/0.35
        if t>total-0.7: f*=max(0.0,(total-t)/0.7)
        img=Image.fromarray(np.clip(f,0,255).astype(np.uint8))
        if t<TITLE: img=draw_title(img)
        for (a,b,txt,who) in CAPTIONS:
            if a<=t<b:
                img=draw_caption(img,txt,who); break
        p.stdin.write(np.asarray(img,np.uint8).tobytes())
        if i%120==0: print("  %d/%d"%(i,NF),flush=True)
    p.stdin.close(); p.wait()
    print("OK",mp4,os.path.getsize(mp4)//1024,"KB")
    json.dump(dict(total=total,cenas=[[s[0],round(s[1],2),round(s[2],2)] for s in S]),
              open(os.path.join(HERE,"../out","novela_plan.json"),"w"),ensure_ascii=False,indent=1)

if __name__=="__main__":
    main()
