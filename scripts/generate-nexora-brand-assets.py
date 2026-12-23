#!/usr/bin/env python3
"""Generate all NEXORA app and installer artwork from the selected hexagon-N mark."""
from __future__ import annotations
import os
import platform
import shutil
import subprocess
import tempfile
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont, ImageFilter

ROOT = Path(os.environ.get("NEXORA_PROJECT_ROOT", Path(__file__).resolve().parents[1]))
ICONS = ROOT / "src-tauri/icons"
WIN = ROOT / "src-tauri/windows"
MAC = ROOT / "src-tauri/macos"
STOPS = [(0.0, (24,245,238)), (.34,(16,169,255)), (.68,(54,88,255)), (1.0,(223,53,255))]

def color(t):
    t = max(0.0, min(1.0, t))
    for i in range(len(STOPS)-1):
        a, ca = STOPS[i]; b, cb = STOPS[i+1]
        if t <= b:
            f = (t-a)/(b-a)
            return tuple(round(x+(y-x)*f) for x,y in zip(ca,cb))
    return STOPS[-1][1]

def gradient(size, mode="horizontal"):
    w,h = size
    strip = Image.new("RGBA",(w,1))
    strip.putdata([(*color((x/max(1,w-1)-.28)/.46 if mode=="mark" else x/max(1,w-1)),255) for x in range(w)])
    return strip.resize((w,h),Image.Resampling.BILINEAR)

def masked(canvas, mask, mode="horizontal", alpha=255):
    layer = gradient(canvas.size,mode)
    if alpha != 255:
        mask = mask.point(lambda v: v*alpha//255)
    canvas.alpha_composite(Image.composite(layer,Image.new("RGBA",canvas.size),mask))

def font(size,bold=False):
    candidates = []
    if platform.system()=="Windows":
        candidates += [r"C:\Windows\Fonts\segoeuib.ttf" if bold else r"C:\Windows\Fonts\segoeui.ttf",
                       r"C:\Windows\Fonts\arialbd.ttf" if bold else r"C:\Windows\Fonts\arial.ttf"]
    if platform.system()=="Darwin":
        candidates += ["/System/Library/Fonts/Supplemental/Arial Bold.ttf" if bold else "/System/Library/Fonts/Supplemental/Arial.ttf"]
    candidates += ["/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf" if bold else "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"]
    for p in candidates:
        try: return ImageFont.truetype(p,size)
        except OSError: pass
    return ImageFont.load_default()

def mark(size=1024):
    r=size*2; sc=r/512
    bg=Image.new("RGBA",(r,r))
    strip=Image.new("RGBA",(r,1))
    strip.putdata([(3+int(3*x/r),7+int(8*x/r),19+int(17*x/r),255) for x in range(r)])
    bg=strip.resize((r,r),Image.Resampling.BILINEAR)
    roundmask=Image.new("L",(r,r)); ImageDraw.Draw(roundmask).rounded_rectangle((0,0,r-1,r-1),radius=int(92*sc),fill=255)
    bg.putalpha(roundmask)
    hp=[(256,54),(418,148),(432,173),(432,339),(418,364),(256,458),(94,364),(80,339),(80,173),(94,148)]
    hp=[(int(x*sc),int(y*sc)) for x,y in hp]
    hm=Image.new("L",(r,r)); ImageDraw.Draw(hm).line(hp+[hp[0]],fill=255,width=int(19*sc),joint="curve")
    masked(bg,hm.filter(ImageFilter.GaussianBlur(int(18*sc))),"horizontal",170)
    masked(bg,hm)
    face=Image.new("L",(r,r))
    pts=[(256,75),(402,160),(407,174),(407,338),(402,352),(256,437),(110,352),(105,338),(105,174),(110,160)]
    ImageDraw.Draw(face).polygon([(int(x*sc),int(y*sc)) for x,y in pts],fill=255)
    dark=Image.new("RGBA",(r,r),(5,11,28,255))
    bg.alpha_composite(Image.composite(dark,Image.new("RGBA",(r,r)),face))
    inner=Image.new("L",(r,r))
    inner_pts=[(256,82),(395,162),(395,350),(256,430),(117,350),(117,162)]
    ImageDraw.Draw(inner).line([(int(x*sc),int(y*sc)) for x,y in inner_pts+[inner_pts[0]]],fill=125,width=max(2,int(4*sc)),joint="curve")
    masked(bg,inner,"horizontal",100)
    nm=Image.new("L",(r,r)); d=ImageDraw.Draw(nm)
    d.rectangle((150*sc,171*sc,198*sc,340*sc),fill=255)
    d.polygon([(157*sc,188*sc),(191*sc,154*sc),(355*sc,324*sc),(321*sc,358*sc)],fill=255)
    d.rectangle((314*sc,171*sc,362*sc,341*sc),fill=255)
    masked(bg,nm.filter(ImageFilter.GaussianBlur(int(17*sc))),"mark",190)
    masked(bg,nm,"mark")
    hi=Image.new("L",(r,r)); hd=ImageDraw.Draw(hi)
    hd.line([(174*sc,326*sc),(174*sc,180*sc)],fill=100,width=max(2,int(6*sc)))
    hd.line([(188*sc,187*sc),(327*sc,330*sc)],fill=65,width=max(2,int(4*sc)))
    white=Image.new("RGBA",(r,r),(220,255,255,255))
    bg.alpha_composite(Image.composite(white,Image.new("RGBA",(r,r)),hi))
    return bg.resize((size,size),Image.Resampling.LANCZOS)

def font_mark(size):
    im=mark(max(128,size))
    return im.resize((size,size),Image.Resampling.LANCZOS)

def header():
    im=Image.new("RGB",(150,57),(4,8,22)); mk=font_mark(47)
    im.paste(mk.convert("RGB"),(3,5),mk.getchannel("A"))
    d=ImageDraw.Draw(im); d.text((54,18),"NEXORA",font=font(18,True),fill=(240,247,255))
    d.line((0,56,149,56),fill=(53,105,255),width=1)
    return im.convert("P",palette=Image.Palette.ADAPTIVE,colors=256)

def sidebar():
    im=Image.new("RGBA",(164,314),(4,8,23,255))
    glow=Image.new("RGBA",im.size); ImageDraw.Draw(glow).ellipse((9,18,155,164),fill=(13,57,128,55))
    im.alpha_composite(glow.filter(ImageFilter.GaussianBlur(27)))
    mk=font_mark(126); im.paste(mk,(19,17),mk.getchannel("A"))
    d=ImageDraw.Draw(im); title=font(20,True); sub=font(6)
    t="NEXORA"; b=d.textbbox((0,0),t,font=title); d.text(((164-b[2]+b[0])/2,177),t,font=title,fill=(238,245,255,255))
    for t,y in [("BROWSER IDENTITY",219),("WORKSPACE",230)]:
        b=d.textbbox((0,0),t,font=sub); d.text(((164-b[2]+b[0])/2,y),t,font=sub,fill=(170,202,245,255))
    d.line((23,260,141,260),fill=(38,126,255,220),width=1)
    d.line((23,260,76,260),fill=(19,230,237,255),width=1)
    d.line((76,260,141,260),fill=(155,62,255,255),width=1)
    return im.convert("RGB").convert("P",palette=Image.Palette.ADAPTIVE,colors=256)

def dmg(size):
    w,h=size
    strip=Image.new("RGBA",(w,1))
    strip.putdata([(3+int(3*x/w),7+int(8*x/w),19+int(17*x/w),255) for x in range(w)])
    im=strip.resize((w,h),Image.Resampling.BILINEAR).convert("RGB")
    s=int(136*w/660); mk=font_mark(s); x=(w-s)//2; y=int(28*w/660)
    im.paste(mk.convert("RGB"),(x,y),mk.getchannel("A"))
    d=ImageDraw.Draw(im); tf=font(max(14,int(29*w/660)),True)
    b=d.textbbox((0,0),"NEXORA",font=tf); d.text(((w-b[2]+b[0])/2,int(174*w/660)),"NEXORA",font=tf,fill=(243,248,255))
    yy=int(300*w/660); left=int(156*w/660); right=int(504*w/660)
    d.line((left,yy,right,yy),fill=(28,130,255),width=max(1,int(w/660)))
    d.line((left,yy,int(490*w/660),yy),fill=(22,222,241),width=max(1,int(w/660)))
    d.polygon([(right,yy),(int(492*w/660),yy-int(8*w/660)),(int(492*w/660),yy+int(8*w/660))],fill=(60,132,255))
    cf=font(max(7,int(10*w/660))); caption="DRAG NEXORA TO APPLICATIONS"
    b=d.textbbox((0,0),caption,font=cf); d.text(((w-b[2]+b[0])/2,int(315*w/660)),caption,font=cf,fill=(174,205,242))
    return im

def icns(icon_path):
    if platform.system()!="Darwin" or not shutil.which("iconutil"): return
    with tempfile.TemporaryDirectory(prefix="nexora-iconset-") as tmp:
        iconset=Path(tmp)/"NEXORA.iconset"; iconset.mkdir()
        with Image.open(icon_path) as src:
            for n in [16,32,128,256,512]:
                src.resize((n,n),Image.Resampling.LANCZOS).save(iconset/f"icon_{n}x{n}.png")
                src.resize((n*2,n*2),Image.Resampling.LANCZOS).save(iconset/f"icon_{n}x{n}@2x.png")
        subprocess.run(["iconutil","-c","icns",str(iconset),"-o",str(ICONS/"icon.icns")],check=True)

def main():
    for d in [ICONS,WIN,MAC]: d.mkdir(parents=True,exist_ok=True)
    p=ICONS/"icon.png"; mark(1024).save(p,format="PNG",optimize=True)
    Image.open(p).resize((256,256),Image.Resampling.LANCZOS).save(ICONS/"icon.ico",format="ICO",
        sizes=[(16,16),(24,24),(32,32),(48,48),(64,64),(128,128),(256,256)])
    icns(p)
    header().save(WIN/"header.bmp",format="BMP")
    sidebar().save(WIN/"sidebar.bmp",format="BMP")
    dmg((660,400)).save(MAC/"dmg-background.png",format="PNG",optimize=True)
    dmg((1320,800)).save(MAC/"dmg-background@2x.png",format="PNG",optimize=True)
    for path in [p,ICONS/"icon.ico",WIN/"header.bmp",WIN/"sidebar.bmp",MAC/"dmg-background.png",MAC/"dmg-background@2x.png"]:
        with Image.open(path) as im: im.verify()
    if platform.system()=="Darwin" and not (ICONS/"icon.icns").is_file():
        raise SystemExit("iconutil did not create icon.icns")
    print("Generated NEXORA app icon, Windows installer artwork and macOS DMG backgrounds.")

if __name__=="__main__": main()