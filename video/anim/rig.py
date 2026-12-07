#!/usr/bin/env python3
"""
Rig 2D procedural — personagem beterraba "Bia" e quiabo "Juca".
Cada membro é desenhado separadamente, então dá para animar de verdade:
braços articulados, pernas andando, boca falando, olhos piscando, folhas balançando.
"""
import math
from PIL import Image, ImageDraw, ImageFilter
import numpy as np

SS = 2  # supersampling do personagem

def lerp(a,b,t): return a+(b-a)*t
def rot(x,y,ang):
    c,s=math.cos(ang),math.sin(ang)
    return x*c-y*s, x*s+y*c

def capsule(d, p0, p1, w, fill):
    x0,y0=p0; x1,y1=p1
    d.line([x0,y0,x1,y1], fill=fill, width=int(w))
    r=w/2
    for (x,y) in (p0,p1):
        d.ellipse([x-r,y-r,x+r,y+r], fill=fill)

def shade(base, k):
    return tuple(max(0,min(255,int(c*k))) for c in base)

# ------------------------------------------------------------------ BIA (beterraba)
BIA = dict(
    body=(150,26,92), body_d=(104,12,64), body_l=(186,54,120),
    leaf=(74,140,52), leaf_d=(44,96,36), leaf_l=(112,178,80),
    dress=(246,236,206), dress_d=(214,200,166), apron=(226,206,158),
    skin_hi=(196,86,140),
)

def draw_bia(d, ox, oy, s, P, C=BIA):
    """ox,oy = pé do personagem em coords da imagem; s = escala (px por unidade)"""
    def T(x,y): return (ox+x*s, oy+y*s)
    def R(r): return max(1,int(r*s))
    bounce=P.get("bounce",0.0)
    lean=P.get("lean",0.0)
    bob=P.get("bob",0.0)
    oy2 = oy - (bounce+bob)*s

    # ---------- sombra
    sh_w = R(120)*(1-0.25*abs(bounce)*4)
    d.ellipse([ox-sh_w, oy-R(14), ox+sh_w, oy+R(14)], fill=(0,0,0,90))

    def P2(x,y):
        # aplica lean (inclinação) em torno da base
        rx,ry = rot(x*s, y*s, lean)
        return (ox+rx, oy2+ry)

    # ---------- pernas
    for side,swing in ((-1,P.get("legL",0.0)),(1,P.get("legR",0.0))):
        hip=(side*40,-140)
        knee=(side*42+swing*30,-74)
        foot=(side*46+swing*52,-8)
        capsule(d, P2(*hip), P2(*knee), R(40), C["body_d"])
        capsule(d, P2(*knee), P2(*foot), R(34), C["body_d"])
        # sapato
        fx,fy=P2(*foot)
        d.ellipse([fx-R(34),fy-R(15),fx+R(34),fy+R(18)], fill=(96,52,32))

    # ---------- braços (2 segmentos, articulados) — atrás do corpo
    for side,key in ((-1,"armL"),(1,"armR")):
        a1=P.get(key,0.35)*side
        a2=P.get(key+"2",0.2)*side
        sh=(side*126,-400)
        ex=(sh[0]+math.sin(a1)*84, sh[1]+math.cos(a1)*84)
        hd=(ex[0]+math.sin(a1+a2)*78, ex[1]+math.cos(a1+a2)*78)
        capsule(d, P2(*sh), P2(*ex), R(40), C["body"])
        capsule(d, P2(*ex), P2(*hd), R(36), C["body_d"])
        hx,hy=P2(*hd)
        d.ellipse([hx-R(30),hy-R(30),hx+R(30),hy+R(30)], fill=C["body"])
        # dedos (dois tracinhos)
        d.line([hx-R(4),hy+R(20),hx-R(10),hy+R(34)], fill=C["body_d"], width=R(6))
        d.line([hx+R(8),hy+R(20),hx+R(6),hy+R(34)], fill=C["body_d"], width=R(6))

    # ---------- corpo (raiz da beterraba, afinando embaixo)
    pts=[]
    for i in range(28):
        a = math.pi*(i/27)          # 0..pi
        x = math.cos(a)*118
        y = -420 - math.sin(a)*35 - 210*math.sin(a)**0.6
        pts.append((x, -140 - (math.sin(a)*300)))
    # contorno: elipse achatada em cima, ponta embaixo
    body=[]
    N=44
    for i in range(N+1):
        t=i/N
        ang=math.pi*(t)            # de 0 a pi (metade)
        pass
    # shape paramétrico: largura varia com y
    prof=[]
    ys=np.linspace(-452,-118,34)
    for y in ys:
        u=(y+452)/334.0           # 0 topo .. 1 base
        if u<0.30:
            w=142*math.sin(math.pi*0.5*min(1,u/0.26))
        else:
            w=142*(1-((u-0.26)/0.74)**1.7*0.62)
        prof.append((w,y))
    left=[(-w,y) for w,y in prof]
    right=[(w,y) for w,y in prof][::-1]
    poly=[P2(x,y) for x,y in left+right]
    d.polygon(poly, fill=C["body"])
    # luz lateral
    d.polygon([P2(x,y) for x,y in [(-w*0.55,y) for w,y in prof]+[(-w*0.10,y) for w,y in prof][::-1]],
              fill=C["body_l"])

    # ---------- vestido/avental
    # saia: silhueta arredondada com barra curva
    skirt=[]
    N=18
    for i in range(N):
        u=i/(N-1); y=lerp(-330,-198,u); w=lerp(88,168,u**0.55)
        skirt.append((-w,y))
    for k in range(13):
        a2=math.pi*(k/12)
        skirt.append((math.cos(a2)*168, -198+math.sin(a2)*26))
    for i in range(N-1,-1,-1):
        u=i/(N-1); y=lerp(-330,-198,u); w=lerp(88,168,u**0.55)
        skirt.append((w,y))
    d.polygon([P2(x,y) for x,y in skirt], fill=C["dress"])
    # pregas da saia
    for kk in (-1,-0.5,0.5,1):
        d.line([P2(kk*60,-322),P2(kk*150,-200)], fill=C["dress_d"], width=R(5))
    # avental com barra arredondada
    ap=[]
    for i in range(10):
        u=i/9; y=lerp(-316,-212,u); ap.append((-lerp(58,96,u),y))
    for k in range(9):
        a2=math.pi*(k/8)
        ap.append((math.cos(a2)*96, -212+math.sin(a2)*16))
    for i in range(9,-1,-1):
        u=i/9; y=lerp(-316,-212,u); ap.append((lerp(96,58,u),y))
    d.polygon([P2(x,y) for x,y in ap], fill=C["apron"])
    d.line([P2(-56,-316),P2(56,-316)], fill=C["dress_d"], width=R(10))
    d.rounded_rectangle([*P2(-34,-286),*P2(34,-238)], radius=R(9), fill=C["dress_d"])
    # alças do avental
    d.line([P2(-46,-330),P2(-34,-402)], fill=C["apron"], width=R(11))
    d.line([P2(46,-330),P2(34,-402)], fill=C["apron"], width=R(11))

    # ---------- cabeça
    hx,hy = P2(0,-612+P.get("headBob",0))
    head_tilt = P.get("headTilt",0.0)
    hr=R(172)
    d.ellipse([hx-hr,hy-hr,hx+hr,hy+hr], fill=C["body"])
    d.ellipse([hx-hr,hy-hr*1.02,hx+hr*0.35,hy+hr*0.4], fill=C["body_l"])

    # ---------- folhas (cabelo) — balançam
    sway = P.get("leafSway",0.0)
    for i in range(7):
        base_a = -math.pi/2 + (i-3)*0.44
        ang = base_a + sway*(0.5+0.5*math.sin(i*1.7+sway*3))
        L = R(108+(i%3)*20)
        wmax = R(40)
        bx,by = hx+math.cos(base_a)*R(120), hy-R(28)
        tip=(bx+math.cos(ang)*L*1.35, by+math.sin(ang)*L*1.35)
        nx,ny = -math.sin(ang), math.cos(ang)
        poly=[]
        for k in range(11):
            u=k/10
            px,py=lerp(bx,tip[0],u), lerp(by,tip[1],u)
            w=wmax*math.sin(math.pi*u**0.85)
            poly.append((px+nx*w,py+ny*w))
        for k in range(10,-1,-1):
            u=k/10
            px,py=lerp(bx,tip[0],u), lerp(by,tip[1],u)
            w=wmax*math.sin(math.pi*u**0.85)
            poly.append((px-nx*w,py-ny*w))
        d.polygon(poly, fill=C["leaf"])
        d.line([bx,by,tip[0],tip[1]], fill=C["leaf_d"], width=R(6))
    # coque
    d.ellipse([hx-R(70),hy-R(186),hx+R(70),hy-R(96)], fill=C["body_l"])

    # ---------- olhos
    blink=P.get("blink",0.0)
    look=P.get("look",(0.0,0.0))
    for side in (-1,1):
        ex_=hx+side*R(62)+look[0]*R(11); ey_=hy-R(16)+look[1]*R(9)
        ew,eh=R(44),R(50)*(1-0.92*blink)
        if eh<R(6): eh=R(6)
        d.ellipse([ex_-ew,ey_-eh,ex_+ew,ey_+eh], fill=(255,255,255))
        if blink<0.55:
            pr=R(30)
            d.ellipse([ex_-pr,ey_-pr,ex_+pr,ey_+pr], fill=(60,28,20))
            d.ellipse([ex_-pr*0.55+look[0]*8,ey_-pr*0.8+look[1]*8,
                       ex_+pr*0.55+look[0]*8,ey_+pr*0.8+look[1]*8], fill=(20,8,6))
            # brilho
            d.ellipse([ex_-pr*0.7,ey_-pr*0.8,ex_-pr*0.1,ey_-pr*0.15], fill=(255,255,255))
        else:
            d.line([ex_-ew,ey_,ex_+ew,ey_], fill=(60,28,20), width=R(7))
        # cílios
        d.arc([ex_-ew-2,ey_-eh-2,ex_+ew+2,ey_+eh+2], 190,350, fill=(30,10,16), width=R(5))

    # ---------- sobrancelhas
    br=P.get("brow",0.0)
    for side in (-1,1):
        bx1=hx+side*R(100); by1=hy-R(88)-br*R(16)
        bx2=hx+side*R(30); by2=hy-R(98)+br*R(6)
        d.line([bx1,by1,bx2,by2], fill=(40,12,20), width=R(12))

    # ---------- nariz e boca
    d.ellipse([hx-R(11),hy+R(14),hx+R(11),hy+R(34)], fill=C["body_d"])
    mo=P.get("mouth",0.0)      # 0 fechada .. 1 aberta
    sm=P.get("smile",0.3)
    mw=R(56)*(0.85+0.35*mo); mh=R(8+46*mo)
    my=hy+R(72)+mo*R(6)
    if mo>0.06:
        d.ellipse([hx-mw/2,my-mh/2,hx+mw/2,my+mh/2], fill=(74,10,26))
        if mo>0.35:
            d.ellipse([hx-mw*0.28,my+mh*0.12,hx+mw*0.28,my+mh*0.46], fill=(214,96,110))
        d.arc([hx-mw/2,my-mh/2,hx+mw/2,my+mh/2], 200,340, fill=(48,6,16), width=R(5))
    else:
        d.arc([hx-mw*0.7,my-R(26)*sm,mx_:=hx+mw*0.7,my+R(10)*sm], 20,160,
              fill=(74,12,26), width=R(8))
    return d

# ------------------------------------------------------------------ JUCA (quiabo)
JUCA = dict(
    body=(96,150,66), body_d=(60,104,44), body_l=(134,186,96),
    leaf=(70,132,54), leaf_d=(42,92,36), leaf_l=(110,170,84),
    dress=(226,222,210), dress_d=(190,186,174), apron=(64,64,72),
    skin_hi=(140,190,110),
)

def draw_juca(d, ox, oy, s, P, C=JUCA):
    def T(x,y): return (ox+x*s, oy+y*s)
    def R(r): return max(1,int(r*s))
    bounce=P.get("bounce",0.0); lean=P.get("lean",0.0); bob=P.get("bob",0.0)
    oy2=oy-(bounce+bob)*s
    sh_w=R(96)
    d.ellipse([ox-sh_w,oy-R(12),ox+sh_w,oy+R(12)], fill=(0,0,0,90))
    def P2(x,y):
        rx,ry=rot(x*s,y*s,lean); return (ox+rx, oy2+ry)

    # pernas
    for side,swing in ((-1,P.get("legL",0)),(1,P.get("legR",0))):
        hip=(side*38,-140); knee=(side*42+swing*34,-74); foot=(side*46+swing*58,-6)
        capsule(d,P2(*hip),P2(*knee),R(30),(40,44,58))
        capsule(d,P2(*knee),P2(*foot),R(26),(40,44,58))
        fx,fy=P2(*foot)
        d.ellipse([fx-R(28),fy-R(13),fx+R(28),fy+R(15)], fill=(28,28,34))

    # corpo: cápsula alta e fina (quiabo), com frisos
    top=-560; bot=-130
    prof=[]
    for y in np.linspace(top,bot,26):
        u=(y-top)/(bot-top)
        w=64*(0.72+0.28*math.sin(math.pi*min(1,max(0,u*1.05))))
        prof.append((w,y))
    poly=[P2(-w,y) for w,y in prof]+[P2(w,y) for w,y in prof][::-1]
    d.polygon(poly, fill=C["body"])
    d.polygon([P2(-w*0.5,y) for w,y in prof]+[P2(-w*0.05,y) for w,y in prof][::-1], fill=C["body_l"])
    for k in range(3):
        yy=lerp(top,bot,0.35+k*0.2)
        d.line([P2(-58,yy),P2(58,yy)], fill=C["body_d"], width=R(5))

    # camiseta
    d.polygon([P2(-64,-430),P2(-74,-150),P2(74,-150),P2(64,-430)], fill=C["apron"])

    # braços
    for side,key in ((-1,"armL"),(1,"armR")):
        a1=P.get(key,0.3)*side; a2=P.get(key+"2",0.25)*side
        sh=(side*58,-430)
        ex=(sh[0]+math.sin(a1)*100, sh[1]+math.cos(a1)*100)
        hd=(ex[0]+math.sin(a1+a2)*94, ex[1]+math.cos(a1+a2)*94)
        capsule(d,P2(*sh),P2(*ex),R(30),C["body"])
        capsule(d,P2(*ex),P2(*hd),R(26),C["body_d"])
        hx,hy=P2(*hd)
        d.ellipse([hx-R(22),hy-R(22),hx+R(22),hy+R(22)], fill=C["body"])

    # cabeça (elipse alongada, formato de quiabo)
    hx,hy=P2(0,-700+P.get("headBob",0))
    hw,hh=R(118),R(168)
    d.ellipse([hx-hw,hy-hh,hx+hw,hy+hh], fill=C["body"])
    d.ellipse([hx-hw,hy-hh,hx-hw*0.35,hy+hh*0.2], fill=C["body_l"])
    # cabinho
    d.line([hx,hy-hh,hx+R(8),hy-hh-R(40)], fill=C["leaf_d"], width=R(14))

    # cabelo/coroa
    for i in range(5):
        a=-math.pi/2+(i-2)*0.42+P.get("leafSway",0)*0.4
        L=R(70+(i%2)*18)
        tip=(hx+math.cos(a)*L,hy-hh*0.86+math.sin(a)*L)
        d.line([hx,hy-hh*0.86,tip[0],tip[1]], fill=C["leaf_d"], width=R(16))

    # olhos
    blink=P.get("blink",0.0); look=P.get("look",(0,0))
    for side in (-1,1):
        ex_=hx+side*R(48)+look[0]*R(10); ey_=hy-R(30)+look[1]*R(8)
        ew,eh=R(38),R(44)*(1-0.92*blink)
        if eh<R(5): eh=R(5)
        d.ellipse([ex_-ew,ey_-eh,ex_+ew,ey_+eh], fill=(255,255,255))
        if blink<0.55:
            pr=R(23)
            d.ellipse([ex_-pr,ey_-pr,ex_+pr,ey_+pr], fill=(56,30,18))
            d.ellipse([ex_-pr*0.55,ey_-pr*0.8,ex_+pr*0.55,ey_+pr*0.8], fill=(18,8,6))
            d.ellipse([ex_-pr*0.7,ey_-pr*0.8,ex_-pr*0.15,ey_-pr*0.2], fill=(255,255,255))
        else:
            d.line([ex_-ew,ey_,ex_+ew,ey_], fill=(56,30,18), width=R(6))

    # sobrancelhas
    br=P.get("brow",0.0)
    for side in (-1,1):
        d.line([hx+side*R(84),hy-R(96)-br*R(16),hx+side*R(22),hy-R(104)+br*R(6)],
               fill=(34,18,14), width=R(11))

    # nariz
    d.ellipse([hx-R(10),hy+R(10),hx+R(10),hy+R(30)], fill=C["body_d"])
    # boca
    mo=P.get("mouth",0.0); sm=P.get("smile",0.4)
    mw=R(52)*(0.85+0.35*mo); mh=R(6+42*mo); my=hy+R(74)+mo*R(4)
    if mo>0.06:
        d.ellipse([hx-mw/2,my-mh/2,hx+mw/2,my+mh/2], fill=(70,12,24))
        if mo>0.35:
            d.ellipse([hx-mw*0.3,my+mh*0.1,hx+mw*0.3,my+mh*0.44], fill=(206,92,104))
        d.arc([hx-mw/2,my-mh/2,hx+mw/2,my+mh/2],200,340, fill=(44,8,14), width=R(5))
    else:
        d.arc([hx-mw*0.7,my-R(24)*sm,hx+mw*0.7,my+R(10)*sm],20,160,
              fill=(70,12,24), width=R(7))
    # barba
    d.arc([hx-R(58),my-R(10),hx+R(58),my+R(70)],20,160, fill=(40,22,16), width=R(9))
    return d
