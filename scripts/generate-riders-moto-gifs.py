#!/usr/bin/env python3
"""Generate the original tiny Riders loop set. Pillow only; no downloads."""
from base64 import b64encode
from io import BytesIO
from math import cos, pi, sin
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

W,H,S=144,92,2
BG='#121925'
FONT='/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf'
F_SMALL=ImageFont.truetype(FONT,8*S)
F_BODY=ImageFont.truetype(FONT,13*S)
MOTIFS={
    'motor-start':('HADİ SÜRELİM','#ffae68','#663d2f'),
    'road-wave':('SELAM SÜRÜCÜ','#ffbc89','#66434f'),
    'coffee-stop':('MOLA VAKTİ','#9cf0d0','#394f56'),
    'ride-safe':('GÜVENLİ SÜRÜŞ','#a8dcff','#34466c'),
    'arrival-flag':('VARDIM','#ffc891','#604638'),
    'sunset-route':('YOL AÇIK','#e1b7fc','#54436c'),
}
def box(points): return tuple(round(v*S) for v in points)
def coords(seq): return [tuple(round(v*S) for v in p) for p in seq]
def line(draw,pts,fill,width=2): draw.line(coords(pts),fill=fill,width=round(width*S),joint='curve')
def dot(draw,x,y,r,fill): draw.ellipse(box((x-r,y-r,x+r,y+r)),fill=fill)
def ring(draw,x,y,r,fill,width=2): draw.ellipse(box((x-r,y-r,x+r,y+r)),outline=fill,width=round(S*width))
def poly(draw,pts,fill): draw.polygon(coords(pts),fill=fill)
def rr(draw,pts,r,color,outline=None): draw.rounded_rectangle(box(pts),round(r*S),fill=color,outline=outline,width=S)
def sticker(draw,x,y,color,scale=1):
    p=lambda a,b:(x+a*scale,y+b*scale)
    for a,b in [(-21,9),(19,9)]:
        ring(draw,*p(a,b),8*scale,'#e7edf6',2.5)
        dot(draw,*p(a,b),2*scale,color)
    line(draw,[p(-21,9),p(-9,-3),p(8,-3),p(-2,9),p(-21,9)],color,1.9)
    line(draw,[p(19,9),p(11,-10),p(15,-14),p(20,-14)],'#e7edf6',2)
    line(draw,[p(-21,-6),p(-6,-6),p(-2,-4)],'#e7edf6',2.6)
    poly(draw,[p(-4,-5),p(1,-10),p(9,-10),p(12,-6),p(7,-2)],color)
    dot(draw,*p(14,-9),2.2*scale,'#fff4d5')
def bike(draw,c,back,t,i):
    dy=cos(2*pi*t)*1.1
    sticker(draw,74,36+dy,c,1.2)
    for k in range(3):
        phase=(i+k*3)%10
        dot(draw,37-phase*2.1,44-phase*.55,1.0+(9-phase)*.12,back if phase>4 else c)
    for k in range(3):
        x=23+(i*5+k*19)%86
        line(draw,[(x,57),(x+11,57)],back,1.1)
def wave(draw,c,back,t,i):
    dx=sin(2*pi*t)*3
    # Glove and cuff form a clearly stylized wave icon.
    rr(draw,(58+dx,47,79+dx,58),4,back,c)
    rr(draw,(53+dx,27,84+dx,49),7,c)
    for x,y,extra in [(55,20,1),(62,14,3),(69,12,6),(76,17,4)]:
        rr(draw,(x+dx,y,x+dx+5,34+extra),2,c)
    line(draw,[(60+dx,36),(69+dx,33),(77+dx,36)],back,1)
    for k in range(3):
        size=3+k*2
        x=93+k*7+(i%3);y=23-k*3
        line(draw,[(x,y),(x+size*.8,y-size*.6),(x+size,y-size*.3)],c if (i+k)%3 else back,1.5)
def coffee(draw,c,back,t,i):
    draw.arc(box((80,34,102,52)),275,90,fill=c,width=3*S)
    rr(draw,(49,31,91,52),6,c)
    rr(draw,(54,36,86,49),4,back)
    line(draw,[(45,58),(98,58)],c,2)
    for k in range(3):
        phase=(t+k/3)%1
        x=61+k*9+sin(phase*2*pi)*1.7
        y=28-phase*10
        line(draw,[(x-2,y),(x+1,y-3),(x,y-5)],c if phase<.6 else back,1.6)
def safe(draw,c,back,t,i):
    x,y=71,34
    poly(draw,[(x,10),(91,18),(92,37),(86,49),(x,60),(56,49),(50,37),(51,18)],back)
    line(draw,[(x,11),(91,18),(92,37),(86,49),(x,59),(56,49),(50,37),(51,18),(x,11)],c,2)
    draw.arc(box((57,20,86,48)),204,355,fill='#e9f2fe',width=2*S)
    rr(draw,(59,33,86,43),3,'#e9f2fe')
    rr(draw,(70,35,85,40),2,back)
    for k in range(2):
        dx=sin((t+k/4)*2*pi)*2
        dot(draw,100+k*8+dx,20+k*7,1.6,c)
def flags(draw,c,back,t,i):
    phase=sin(2*pi*t)
    line(draw,[(58,58),(83,19)],c,2.6)
    line(draw,[(86,58),(60,19)],c,2.6)
    for left,dy,sgn in [(43,0,1),(79,1,-1)]:
        for row in range(3):
            for col in range(3):
                x=left+col*7
                z=lambda a: dy+sin((a+phase*.8)*1.5)*1.6*sgn
                ya=16+row*6+z(col);yb=16+row*6+z(col+1)
                poly(draw,[(x,ya),(x+7,yb),(x+7,yb+6),(x,ya+6)],
                     '#fff3dc' if (row+col)%2==0 else back)
def dusk(draw,c,back,t,i):
    x=72+sin(2*pi*t)*3;y=26+cos(2*pi*t)*1.2
    dot(draw,x,y,13,back);dot(draw,x,y,9,c)
    poly(draw,[(25,50),(48,31),(58,41),(68,35),(81,49),(98,27),(121,50)],'#323855')
    line(draw,[(31,54),(49,51),(72,52),(86,56),(113,59)],c,1.8)
    line(draw,[(37,58),(52,55),(70,56),(85,59)],back,1.4)
    sticker(draw,72+sin(2*pi*t)*11,47,c,.54)
FUNCS=(bike,wave,coffee,safe,flags,dusk)
def draw_frame(title,c,back,index,i):
    img=Image.new('RGB',(W*S,H*S),BG); draw=ImageDraw.Draw(img)
    rr(draw,(1,1,143,91),11,'#182130','#26364b')
    rr(draw,(7,7,137,64),8,'#141d2c')
    for x,y in [(17,17),(126,18),(20,55),(121,53),(37,12),(111,13)]:
        dot(draw,x,y,.7,back)
    t=i/10;FUNCS[index](draw,c,back,t,i)
    draw.text(box((72,73)),title,font=F_BODY,fill='#edf1f8',anchor='mm')
    line(draw,[(59,83),(85,83)],back,1)
    dot(draw,61+i*22/9,83,1.3,c)
    return img.resize((W,H),Image.Resampling.LANCZOS)
def encoded(data): return b64encode(data.getvalue()).decode('ascii')
base=Path(__file__).resolve().parents[1]
entries=[]
for index,(key,(title,color,back)) in enumerate(MOTIFS.items()):
    frames=[draw_frame(title,color,back,index,i) for i in range(10)]
    palette=frames[0].quantize(colors=54,method=Image.Quantize.MEDIANCUT,dither=Image.Dither.NONE)
    clips=[frame.quantize(palette=palette,dither=Image.Dither.NONE) for frame in frames]
    gif,png=BytesIO(),BytesIO()
    clips[0].save(gif,format='GIF',save_all=True,append_images=clips[1:],duration=100,loop=0,disposal=1,optimize=True)
    clips[0].save(png,format='PNG',optimize=True,bits=6)
    assert len(gif.getvalue())<25000
    entries.append(f"  '{key}': {{gif:'data:image/gif;base64,{encoded(gif)}', still:'data:image/png;base64,{encoded(png)}'}},")
    print(key,len(gif.getvalue()),len(png.getvalue()))
target=base/'src/assets/pilotMotoGifAssets.ts'
target.write_text("// Generated by scripts/generate-riders-moto-gifs.py; original Riders artwork.\nexport const motoGifAssets={\n"+'\n'.join(entries)+"\n} as const;\n")
