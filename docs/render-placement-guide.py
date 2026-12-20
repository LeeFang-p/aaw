"""Generate the placement guide from vector primitives. Run with Python 3 and Pillow."""
import math
from pathlib import Path
from PIL import Image, ImageDraw, ImageColor

OUT = Path(__file__).resolve().parents[1] / "miniprogram" / "assets" / "gifs"
W, H, SCALE = 300, 220, 3
SIZE = (210, 154)
BG = "#FFF1E7"
INK = "#17181C"
TEAL = "#008B83"
ORANGE = "#E35834"


def tween(t, a, b):
    x = min(1, max(0, (t-a)/(b-a)))
    return x*x*(3-2*x)


def mix(a, b, t):
    return tuple(round(x+(y-x)*t) for x,y in zip(ImageColor.getrgb(a), ImageColor.getrgb(b)))


def frame(stage, i):
    canvas = Image.new("RGB", (W*SCALE, H*SCALE), BG)
    d = ImageDraw.Draw(canvas)
    t = i / 60

    def coords(items):
        return tuple(round(v*SCALE) for v in items)

    def line(points, color, width):
        d.line([coords(p) for p in points], color, round(width*SCALE), joint="curve")
        for x,y in [points[0], points[-1]]:
            circle(x, y, width/2, color)

    def circle(x, y, r, color):
        d.ellipse(coords((x-r, y-r, x+r, y+r)), color)

    def box(x, y, w, h, r, color):
        d.rounded_rectangle(coords((x,y,x+w,y+h)), round(SCALE*r), color)

    def poly(points, color):
        d.polygon([coords(p) for p in points], color)

    def curve(a, b, c, e):
        return [tuple((1-z)**3*u + 3*z*(1-z)**2*v + 3*z*z*(1-z)*w + z**3*x
                      for u,v,w,x in zip(a,b,c,e)) for z in (j/36 for j in range(37))]

    def arrow(x, y, angle, length, color, width=6):
        def at(dx, dy):
            return x+dx*math.cos(angle)-dy*math.sin(angle), y+dx*math.sin(angle)+dy*math.cos(angle)
        line([at(-length,0), (x,y)], color, width)
        line([at(-11,-11), (x,y), at(-11,11)], color, width)

    def star(x,y,r,col):
        poly([(x,y-r),(x+r*.27,y-r*.25),(x+r,y),(x+r*.27,y+r*.25),
              (x,y+r),(x-r*.27,y+r*.25),(x-r,y),(x-r*.27,y-r*.25)],col)

    # A cutaway close-up keeps the motion independent of the selected muscle.
    fit = stage == "fit"
    drop = tween(t,.11,.43) * (1-tween(t,.83,1)) if fit else 1
    band = tween(t,.42,.66) * (1-tween(t,.77,.91)) if fit else 1
    y = 11 + 53*drop
    if fit:
        y += 2*math.sin(math.tau*t*2)*(1-drop)
    squeeze = tween(t,0,.6) * (1-tween(t,.82,1))
    if stage == "release":
        squeeze = 1-squeeze
    if stage not in ("contract", "release"):
        squeeze = 0
    # Soft shadow and tapered contour of the limb.
    d.ellipse(coords((15,188,284,212)), "#F8D9C5")
    top = curve((-6,131),(61,107),(102,119),(150,119)) + curve((150,119),(212,119),(260,139),(308,133))
    lower = curve((308,187),(258,183),(213,207),(142,202)) + curve((142,202),(80,198),(20,200),(-6,191))
    poly(top+lower, "#F4A373")
    poly(top+curve((308,169),(228,168),(164,217),(-6,166)), "#FFC394")
    poly(top+curve((308,145),(217,157),(165,114),(-6,154)), "#FFD8AE")
    line(top,"#BE664A",2.8)
    line(lower,"#BE664A",2.8)
    line(curve((74,131),(100,127),(125,130),(141,129)), "#FFEACD",4)
    # Rolled sleeve.
    poly([(-6,111),(39,102),(41,204),(-6,207)],"#434858")
    poly([(-6,111),(37,103),(31,167),(-6,180)],"#686E7B")
    poly([(-6,111),(37,103),(31,124),(-6,133)],"#9499A5")
    for k,col in [(5,"#CC7956"),(2,"#282A33"),(0,"#525869")]:
        edge=curve((34+k,108),(18+k,126),(22+k,180),(34+k,200))
        line(edge,col,22)
    line(curve((32,106),(23,119),(20,143),(22,158)), "#ACB1BC",6)
    line(curve((50,181),(48,168),(49,165),(48,160)), "#E58D66",2.5)

    # Muscle fibers and motion cues are illustrative, not measurements.
    if stage in ("contract","release"):
        for j in range(-2,3):
            lift = j*(6+3*squeeze)
            fiber = curve((58,157+j*2),(105,153+lift),(175,164+lift),(268,159+j*1.5))
            line(fiber, mix("#F2A176","#E55238",.12+.8*squeeze), 3.2)
    # The strap closes around the limb after all contacts are in place.
    if band > 0:
        bottom=119+85*band
        box(121,114,60,bottom-109,8,"#AE614A")
        box(119,111,60,bottom-108,8,"#AC4508")
        box(123,113,52,bottom-114,6,"#EA650C")
        box(128,113,28,bottom-114,4,"#F98025")
        for k in (126,170):
            for j in range(121, int(bottom)-5, 8):
                line([(k,j),(k,j+3)],"#FFDA9B",1.5)
        if bottom>149:
            box(117,bottom-25,64,22,5,"#65514A")
            box(120,bottom-23,58,16,4,"#FFFFFF")
            box(125,bottom-19,48,8,2,"#A23D0B")
            box(133,bottom-18,24,4,1,"#FF8E30")
    if fit:
        # Gold pads point towards skin, with a dotted alignment path.
        for x in (116,150,184):
            for j in range(114,round(y+61),-9):
                circle(x,j,2,"#916045")
            if drop < .97:
                d.ellipse(coords((x-8,116,x+8,122)), "#DC895C")
        if drop < .96:
            for x in (69,231):
                arrow(x,84+10*math.sin(math.tau*t*3)+drop*15,math.pi/2,29,"#DC5C0B",6)
    # Core side view: black housing, orange strap and three gold contacts.
    for x in (116,150,184):
        box(x-10,y+42,20,15,5,"#8B5021")
        box(x-8,y+43,16,12,4,"#FFB83A")
        box(x-6,y+48,9,4,2,"#FFE799")
    box(88,y+5,124,44,13,INK)
    box(88,y+3,124,40,13,"#353841")
    box(89,y+5,122,29,11,"#23262F")
    line([(101,y+7),(198,y+7)],"#555962",2)
    # Unmarked side panel and strap retainer.
    box(115,y,70,33,7,"#9EA2A9")
    box(115,y,70,30,6,"#FFFFFF")
    box(120,y+3,60,21,4,"#AA430C")
    box(123,y+3,54,19,3,"#F98025")
    for x in range(127,176,6):
        line([(x,y+5),(x,y+19)],"#FFB347",1.6)
    for x in (101,199):
        circle(x,y+20,4.5,INK)
        circle(x,y+20,2.5,"#696F79")
    # The same action is repeated until the live self-check advances.
    # Highlight the clasp without implying that a real signal has passed.
    if fit and band>.1:
        for sign in (-1,1):
            for j in (-1,0,1):
                direction=sign*(1-.12*abs(j))
                reach=10+5*math.sin(t*40)
                start=150+sign*53
                line([(start,36+j*10),(start+direction*reach*band,36+j*(10+reach*band*.8))],
                     mix(BG,"#EA650C",band),4)
    if stage == "rest":
        for x in (101,150,199):
            wave = math.sin(t*math.tau+(x-101)*.046)
            r = 9+4*wave
            circle(x,32,r+5,"#BFE9DE")
            circle(x,32,r,"#008B83")
            circle(x-2,30,r*.6,"#4BC8B6")
    if stage in ("contract","release"):
        contracting=stage=="contract"
        accent=ORANGE if contracting else TEAL
        for sign in (-1,1):
            dx = (79-34*t) if contracting else (69+31*t)
            angle = math.pi if (sign==1)==contracting else 0
            arrow(150+sign*dx,32,angle,33,mix(BG,accent,min(1,.24+5*min(t,1-t))),7)
        for j in range(-1,2):
            h = (10 if j else 16)*(0.48+.52*squeeze)
            box(146+j*14,32-h,8,h*2,4,accent)
    if stage=="done":
        circle(150,30,26,"#B8ECE3")
        circle(150,30,21,TEAL)
        line([(139,30),(147,38),(162,22)],"white",5)
        for x,yy,r in [(104,36,10),(190,17,8),(210,43,6)]:
            star(x,yy,r,"#EEAC2C")
    return canvas.resize(SIZE,Image.Resampling.LANCZOS)


def encode(stage):
    frames=[frame(stage,i) for i in range(1 if stage=="done" else 60)]
    # Global palette avoids color flicker and lets the GIF store only changed rectangles.
    sample=Image.new('RGB',(SIZE[0], SIZE[1]*len(frames[::5])))
    for k,im in enumerate(frames[::5]):
        sample.paste(im,(0,k*SIZE[1]))
    palette=sample.quantize(64,method=Image.Quantize.MEDIANCUT)
    frames=[im.quantize(palette=palette,dither=Image.Dither.NONE) for im in frames]
    path=OUT/("guide-"+stage+(".png" if stage=="done" else ".gif"))
    if stage=="done":
        frames[0].save(path,optimize=True)
    else:
        frames[0].save(path, save_all=True, append_images=frames[1:], loop=0,
                       disposal=1, duration=50, palette=frames[0].getpalette(), optimize=True)
    with Image.open(path) as im:
        print(path.name, im.n_frames, path.stat().st_size)
        assert im.n_frames == len(frames)
        if stage != "done":
            assert im.info["loop"] == 0
            for i in range(im.n_frames):
                im.seek(i)
                assert im.info["duration"] == 50


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name in ("fit","rest","contract","release","done"):
        encode(name)

