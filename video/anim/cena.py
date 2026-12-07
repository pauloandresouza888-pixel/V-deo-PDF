#!/usr/bin/env python3
"""
Cena animada completa: cozinha vetorial + Bia e Juca rigados.
Boca sincronizada no áudio, piscadas, braços, pernas andando, câmera.
Renderiza mp4 com trilha.
"""
import os, math, subprocess
import numpy as np
from PIL import Image, ImageDraw, ImageFont
import rig

HERE=os.path.dirname(os.path.abspath(__file__))
FF=subprocess.run(["python3","-c","import imageio_ffmpeg;print(imageio_ffmpeg.get_ffmpeg_exe())"],
                  capture_output=True,text=True).stdout.strip()
W,H,FPS=1080,1920,30
FONT="/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

# ---------------------------------------------------------------- áudio
LINES=[
 dict(f="a1-bia.mp3", who="bia", gap=0.30),
 dict(f="a2-juca.mp3", who="juca", gap=0.30),
 dict(f="a3-bia.mp3", who="bia", gap=0.40),
 dict(f="a4-nar.mp3", who="nar", gap=0.40),
]
TAIL=1.0

def probe(p):
    o=subprocess.run([FF,"-hide_banner","-i",p,"-f","null","-"],capture_output=True,text=True).stderr
    t=o.split("time=")[-1].split()[0]; a,b,c=t.split(":"); return int(a)*3600+int(b)*60+float(c)

def envelope(p):
    raw=subprocess.run([FF,"-v","quiet","-i",p,"-ac","1","-ar","16000","-f","s16le","-"],
                       capture_output=True).stdout
    a=np.frombuffer(raw,dtype=np.int16).astype(np.float32)/32768.0
    hop=16000//FPS; n=max(2,len(a)//hop)
    e=np.array([np.sqrt(np.mean(a[i*hop:(i+1)*hop]**2)) for i in range(n)],np.float32)
    hi=np.percentile(e,90) or 1.0
    e=np.clip(e/(hi*0.92),0,1.4)
    # suaviza
    for _ in range(2):
        e=np.convolve(e,[0.25,0.5,0.25],"same")
    return e

# ---------------------------------------------------------------- cenário
KITCH=(246,232,214); KITCH_D=(224,204,180); TILE=(233,219,201)
WOOD=(163,116,74); WOOD_D=(128,88,54)
def scene_bg():
    img=Image.new("RGB",(W,H),KITCH)
    d=ImageDraw.Draw(img)
    # parede + azulejos
    d.rectangle([0,0,W,int(H*0.62)], fill=KITCH)
    for y in range(int(H*0.10), int(H*0.52), 96):
        for x in range(0,W,96):
            d.rectangle([x+3,y+3,x+93,y+93], outline=(216,198,176), width=3)
    # janela
    d.rectangle([60,150,460,700], fill=(210,234,244))
    d.rectangle([60,150,460,700], outline=(150,110,72), width=14)
    d.line([260,150,260,700], fill=(150,110,72), width=12)
    d.line([60,420,460,420], fill=(150,110,72), width=12)
    # luz do sol
    d.polygon([(460,220),(760,60),(760,560),(460,640)], fill=(255,244,214))
    # prateleira
    d.rectangle([620,300,1030,330], fill=WOOD)
    for i,(cx,col) in enumerate([(680,(206,92,80)),(760,(120,164,196)),(840,(226,180,96)),(930,(150,180,130))]):
        d.rectangle([cx-34,232,cx+34,300], fill=col, outline=(120,90,60), width=4)
    # bancada
    d.rectangle([0,int(H*0.60),W,int(H*0.66)], fill=WOOD)
    d.rectangle([0,int(H*0.66),W,H], fill=(206,184,158))
    # piso
    d.rectangle([0,int(H*0.86),W,H], fill=(196,150,110))
    for x in range(-200,W+200,150):
        d.line([x,H,x-260,int(H*0.86)], fill=(172,128,92), width=6)
    d.line([0,int(H*0.86),W,int(H*0.86)], fill=(150,108,76), width=10)
    # panelas penduradas
    for i,x in enumerate((830,930)):
        d.line([x,330,x,420], fill=(120,120,128), width=6)
        d.ellipse([x-52,410,x+52,510], fill=(150,152,160), outline=(110,112,120), width=5)
    # fogão
    d.rectangle([700,760,1060,1090], fill=(196,198,204), outline=(150,152,160), width=6)
    d.ellipse([760,800,880,880], fill=(60,60,66))
    d.ellipse([900,800,1020,880], fill=(60,60,66))
    # vaso de planta
    d.rectangle([150,700,300,800], fill=(198,112,86))
    for a in range(-70,71,25):
        d.line([225,710,225+math.sin(math.radians(a))*90,710-abs(math.cos(math.radians(a)))*120],
               fill=(96,150,86), width=14)
    return img

def draw_pizza(img, cx, cy, r, t):
    d=ImageDraw.Draw(img)
    d.ellipse([cx-r,cy-r*0.34,cx+r,cy+r*0.34], fill=(120,80,52))       # sombra
    d.ellipse([cx-r,cy-r*0.66,cx+r,cy+r*0.66], fill=(226,168,84))      # massa
    d.ellipse([cx-r*0.86,cy-r*0.56,cx+r*0.86,cy+r*0.56], fill=(232,120,62))  # molho
    d.ellipse([cx-r*0.80,cy-r*0.50,cx+r*0.80,cy+r*0.50], fill=(246,206,120)) # queijo
    for i,(dx,dy,rr) in enumerate([(-120,-40,46),(-20,-70,50),(90,-40,44),(-70,40,48),
                                   (40,50,46),(150,20,38),(-170,10,34)]):
        d.ellipse([cx+dx-rr*0.5,cy+dy-rr*0.34,cx+dx+rr*0.5,cy+dy+rr*0.34], fill=(196,60,52))
    # bolhas/fermento
    for i in range(7):
        a=i*0.9; rr=r*(0.45+0.1*math.sin(i))
        bx=cx+math.cos(a)*rr; by=cy+math.sin(a)*rr*0.6
        d.ellipse([bx-16,by-10,bx+16,by+10], fill=(252,226,160))
    return d

# ---------------------------------------------------------------- fala → parâmetros
def params_at(t, lines, envs, total):
    """retorna (who_is_speaking, mouth, headSway, gesto)"""
    for i,(L,d,t0) in enumerate(lines):
        if t0-0.06 <= t < t0+d+0.10:
            j=int((t-t0)*FPS)
            ev=envs[L["f"]]
            j=max(0,min(j,len(ev)-1))
            return L["who"], float(ev[j]), i
    return None, 0.0, -1

def mouth_of(ev):
    if ev<0.10: return 0.0
    return min(1.0, (ev-0.10)/0.72)

# ---------------------------------------------------------------- desenho de personagem
def draw_char(canvas, who, ox, oy, s, P):
    layer=Image.new("RGBA",(canvas.width*2, canvas.height*2),(0,0,0,0))
    d=ImageDraw.Draw(layer)
    fn = rig.draw_bia if who=="bia" else rig.draw_juca
    fn(d, ox*2, oy*2, s*2, P)
    layer=layer.resize(canvas.size, Image.LANCZOS)
    canvas.paste(layer,(0,0),layer)

def main():
    lines=[]; t=0.0
    for L in LINES:
        p=os.path.join(HERE,L["f"]); d=probe(p)
        lines.append((L,d,t)); t+=d+L["gap"]
    total=t+TAIL
    envs={L["f"]:envelope(os.path.join(HERE,L["f"])) for L in LINES}
    NF=int(total*FPS)+2
    print("total %.2fs  %d quadros"%(total,NF))

    # áudio final
    wav=os.path.join(HERE,"anim.wav")
    ins=[]; filt=[]; parts=[]; idx=0
    for L,d,t0 in lines:
        ins.append(os.path.join(HERE,L["f"]))
        filt.append(f"[{idx}:a]aresample=44100,volume=1.0,adelay={int(t0*1000)}|{int(t0*1000)}[v{idx}]")
        parts.append(f"[v{idx}]"); idx+=1
    # trilha leve
    filt.append(f"sine=frequency=196:sample_rate=44100:duration={total},tremolo=f=0.15:d=0.3,volume=0.012[m1]")
    filt.append(f"sine=frequency=294:sample_rate=44100:duration={total},volume=0.008[m2]")
    parts+=["[m1]","[m2]"]
    filt.append("".join(parts)+f"amix=inputs={len(parts)}:normalize=0,loudnorm=I=-15:TP=-1.5:LRA=11[o]")
    cmd=[FF,"-y","-v","error"]
    for p in ins: cmd+=["-i",p]
    cmd+=["-filter_complex",";".join(filt),"-map","[o]","-ar","44100","-ac","2",wav]
    subprocess.run(cmd,check=True)

    bg=scene_bg()
    mp4=os.path.join(HERE,"anim_master.mp4")
    p=subprocess.Popen([FF,"-y","-v","error","-f","rawvideo","-pix_fmt","rgb24","-s",f"{W}x{H}",
                        "-r",str(FPS),"-i","-","-i",wav,"-shortest","-c:v","libx264","-preset","medium",
                        "-crf","20","-pix_fmt","yuv420p","-c:a","aac","-b:a","160k",
                        "-movflags","+faststart",mp4],stdin=subprocess.PIPE)

    rng=np.random.default_rng(4)
    # piscadas por personagem
    blinks={"bia":[], "juca":[]}
    for who in blinks:
        x=0.7
        while x<total:
            blinks[who].append(x); x+=2.1+float(rng.random())*2.2
    # linha do tempo de gestos (índice da fala, quem)
    for i in range(NF):
        tt=i/FPS
        who,mouthEv,li=params_at(tt,lines,envs,total)
        img=bg.copy()
        d=ImageDraw.Draw(img)

        # ---- pizza na mesa (aparece depois da 1ª fala)
        pizza_scale=1.0
        if tt>6.2: pizza_scale=min(1.0,1.0+0.0)

        # ---- parâmetros da Bia
        talking_bia = (who=="bia")
        mb=mouth_of(mouthEv) if talking_bia else 0.0
        # gesto de braços conforme a fala
        arm_raise=0.0
        if talking_bia and li==0:
            arm_raise=1.15+0.35*math.sin(tt*7.0)
        elif talking_bia and li==2:
            arm_raise=0.55+0.25*math.sin(tt*5.0)
        Pb=dict(
            mouth=mb, smile=0.35, blink=1.0 if any(abs(tt-b)<0.05 for b in blinks["bia"]) else 0.0,
            headBob=math.sin(tt*2.0)*4 + (3 if talking_bia else 0),
            headTilt=math.sin(tt*1.3)*0.02,
            armL=0.55+arm_raise*0.9+math.sin(tt*1.7)*0.06,
            armR=0.45+arm_raise*0.2+math.cos(tt*1.9)*0.05,
            armL2=0.35-0.15*arm_raise, armR2=0.30,
            legL=0.0, legR=0.0, bounce=0.0, lean=0.02*math.sin(tt*1.1),
            leafSway=math.sin(tt*1.6)*0.16,
            brow=0.5 if mb>0.4 else 0.0,
            look=(-0.4,0.1) if not talking_bia else (0.2,0.0),
        )
        # ---- parâmetros do Juca
        talking_juca=(who=="juca")
        mj=mouth_of(mouthEv) if talking_juca else 0.0
        Pj=dict(
            mouth=mj, smile=0.45, blink=1.0 if any(abs(tt-b)<0.05 for b in blinks["juca"]) else 0.0,
            headBob=math.sin(tt*1.8+1.0)*4+(3 if talking_juca else 0),
            headTilt=-0.03*math.sin(tt*1.2),
            armL=0.45+math.sin(tt*1.5)*0.07, armR=0.45+math.cos(tt*1.6)*0.07,
            armL2=0.3, armR2=0.3, legL=0, legR=0,
            lean=-0.02*math.sin(tt*1.3), leafSway=math.sin(tt*1.4)*0.2,
            brow=0.6 if talking_juca else 0.0,
            look=(0.4,0.05) if not talking_juca else (-0.2,0.0),
        )

        # chão: Bia à esquerda, Juca à direita
        ground=int(H*0.895)
        draw_char(img,"juca", int(W*0.760), ground, 0.95, Pj)
        draw_char(img,"bia",  int(W*0.365), ground, 1.05, Pb)

        # pizza na frente dos dois, na mesa
        draw_pizza(img, int(W*0.555), int(H*0.790), 225, tt)

        # ---- enquadramento de câmera (zoom vertical 1.28x centrado nos personagens)
        ZOOM=1.28
        cw, chh = int(W/ZOOM), int(H/ZOOM)
        cx = int(W*0.50); cy = int(H*0.60)
        x0 = max(0, min(W-cw, cx-cw//2)); y0 = max(0, min(H-chh, cy-chh//2))
        img = img.crop((x0, y0, x0+cw, y0+chh)).resize((W,H), Image.LANCZOS)

        # legendas
        for L,dur,t0 in lines:
            if t0-0.10<=tt<t0+dur+0.10:
                txt={"a1-bia.mp3":("Juca! Vem cá correndo! O bolo cresceu!","BIA"),
                     "a2-juca.mp3":("Isso não é bolo. É a pizza de ontem com fermento.","JUCA"),
                     "a3-bia.mp3":("Milagre a gente não joga fora. Serve com café.","BIA"),
                     "a4-nar.mp3":("Sempre tem um milagre. E sempre tem alguém pra comer.",None)}[L["f"]]
                body,nm=txt
                f=ImageFont.truetype(FONT,58); fn=ImageFont.truetype(FONT,32)
                dd=ImageDraw.Draw(img)
                words=body.split(); lines_=[]; cur=""
                for w_ in words:
                    s_=(cur+" "+w_).strip()
                    if dd.textlength(s_,font=f)<=W-160: cur=s_
                    else: lines_.append(cur); cur=w_
                if cur: lines_.append(cur)
                y=1580
                for k,l in enumerate(lines_):
                    lx=(W-dd.textlength(l,font=f))/2
                    dd.text((lx,y+k*74),l,font=f,fill=(0,0,0),stroke_width=9,stroke_fill=(0,0,0))
                    dd.text((lx,y+k*74),l,font=f,fill=(255,255,255),stroke_width=2,stroke_fill=(0,0,0))
                if nm:
                    tw=dd.textlength(nm,font=fn)
                    dd.rectangle([0,1450,W,1502],fill=(0,0,0))
                    dd.text(((W-tw)/2,1458),nm,font=fn,fill=(255,214,90))
                break

        # vinheta leve + grão
        arr=np.asarray(img,np.float32)
        yy,xx=np.mgrid[0:H,0:W]
        r=np.sqrt(((xx-W/2)/(W/2))**2+((yy-H/2)/(H/2))**2)
        arr*= np.clip(1.0-0.16*np.clip((r-0.75)/0.6,0,1),0,1)[...,None]
        arr+= rng.normal(0,2.5,(H,W,1))
        p.stdin.write(np.clip(arr,0,255).astype(np.uint8).tobytes())
        if i%90==0: print("  %d/%d"%(i,NF),flush=True)
    p.stdin.close(); p.wait()
    print("OK",mp4,os.path.getsize(mp4)//1024,"KB")

if __name__=="__main__":
    main()
