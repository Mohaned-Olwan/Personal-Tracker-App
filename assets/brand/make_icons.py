import math, subprocess, os
B='assets/brand'
def arc(cx,cy,r,a0,a1):
    p=lambda a:(cx+r*math.cos(math.radians(a)), cy+r*math.sin(math.radians(a)))
    x0,y0=p(a0); x1,y1=p(a1)
    large=1 if (a1-a0)%360>180 else 0
    return f"M{x0:.2f},{y0:.2f} A{r},{r} 0 {large} 1 {x1:.2f},{y1:.2f}"

def mark(scale=1.0, mono=False):
    # ring of 5 segments + rising check, centered on 512,512
    r=318; sw=68; gap=16
    segs=[]
    for i in range(5):
        cap=(sw/(2*math.pi*r))*360/2
        c0=-90+i*72
        a0=c0-36+gap/2+cap
        a1=c0+36-gap/2-cap
        op = 1.0
        stroke = '#FFFFFF' if mono else 'url(#ring)'
        if mono: op=1.0
        segs.append(f'<path d="{arc(512,512,r,a0,a1)}" fill="none" stroke="{stroke}" stroke-width="{sw}" stroke-linecap="round" opacity="{op}"/>')
    chk_col = '#FFFFFF' if mono else '#F2FFF9'
    check=(f'<path d="M386,520 L476,608 L644,420" fill="none" stroke="{chk_col}" stroke-width="84" '
           'stroke-linecap="round" stroke-linejoin="round"/>')
    # small arrow tip on the rising stroke
    tip=(f'<path d="M598,402 L668,394 L660,464" fill="none" stroke="{chk_col}" stroke-width="44" '
         'stroke-linecap="round" stroke-linejoin="round"/>')
    t=f'translate({512-512*scale:.1f},{512-512*scale:.1f}) scale({scale})'
    return f'<g transform="{t}">' + ''.join(segs) + check + '</g>'

DEFS='''<defs>
<radialGradient id="bg" cx="38%" cy="30%" r="85%">
 <stop offset="0" stop-color="#16242B"/><stop offset="0.55" stop-color="#0D141A"/><stop offset="1" stop-color="#080B0F"/>
</radialGradient>
<linearGradient id="ring" gradientUnits="userSpaceOnUse" x1="200" y1="860" x2="830" y2="170">
 <stop offset="0" stop-color="#11B88A"/><stop offset="0.55" stop-color="#2DD4A3"/><stop offset="1" stop-color="#8BF5D2"/>
</linearGradient>
<radialGradient id="glow" cx="50%" cy="50%" r="50%">
 <stop offset="0" stop-color="#2DD4A3" stop-opacity="0.22"/><stop offset="1" stop-color="#2DD4A3" stop-opacity="0"/>
</radialGradient>
</defs>'''
BG='<rect width="1024" height="1024" fill="url(#bg)"/><circle cx="512" cy="512" r="430" fill="url(#glow)"/>'
svg=lambda body:f'<svg xmlns="http://www.w3.org/2000/svg" width="1024" height="1024" viewBox="0 0 1024 1024">{DEFS}{body}</svg>'

files={
 'icon.svg': svg(BG+mark(1.0)),
 'foreground.svg': svg(mark(0.8)),
 'background.svg': svg(BG),
 'monochrome.svg': svg(mark(0.8,mono=True)),
 'splash.svg': svg(mark(1.0)),
}
for n,s in files.items(): open(f'{B}/{n}','w').write(s)
def r(src,out,size): subprocess.run(['rsvg-convert','-w',str(size),'-h',str(size),f'{B}/{src}','-o',out],check=True)
r('icon.svg','assets/icon.png',1024)
r('foreground.svg','assets/android-icon-foreground.png',1024)
r('background.svg','assets/android-icon-background.png',1024)
r('monochrome.svg','assets/android-icon-monochrome.png',1024)
r('splash.svg','assets/splash-icon.png',1024)
r('icon.svg','assets/favicon.png',48)
r('icon.svg','public/icons/apple-touch-icon.png',180)
r('icon.svg','public/icons/icon-192.png',192)
r('icon.svg','public/icons/icon-512.png',512)
# maskable: mark with extra padding
open(f'{B}/maskable.svg','w').write(svg(BG+mark(0.72)))
r('maskable.svg','public/icons/icon-maskable-512.png',512)
print('ok')
