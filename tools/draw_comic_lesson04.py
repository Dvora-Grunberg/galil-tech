import sys, random, math
from PIL import Image, ImageDraw
OUT=sys.argv[1]
S=2; W,H=800*S,620*S
OL=(40,40,40)
def lettuce(d,x,y,r,sick,seed):
    rnd=random.Random(seed)
    if sick:
        cols=[(186,140,60),(160,110,50),(205,170,80)]
    else:
        cols=[(60,150,70),(90,180,80),(130,205,100)]
    for k,(dx,dy,rr) in enumerate([(-.55,.1,.6),(.55,.1,.6),(0,-.35,.62),(-.3,.25,.55),(.3,.25,.55),(0,.05,.5)]):
        c=cols[k%3]; R=r*rr
        d.ellipse([x+dx*r-R,y+dy*r-R,x+dx*r+R,y+dy*r+R],fill=c,outline=OL,width=3*S)
    if sick:
        for _ in range(5):
            sx=x+rnd.uniform(-.6,.6)*r; sy=y+rnd.uniform(-.4,.4)*r; sr=rnd.uniform(.07,.13)*r
            d.ellipse([sx-sr,sy-sr,sx+sr,sy+sr],fill=(95,60,30))
    else:
        d.arc([x-r*.35,y-r*.1,x+r*.35,y+r*.5],200,340,fill=(30,100,40),width=3*S)
def farmer(d,x,y,mood):
    sk=(240,200,160)
    # body
    d.rounded_rectangle([x-55*S,y,x+55*S,y+150*S],radius=25*S,fill=(70,110,190),outline=OL,width=4*S)
    d.line([x-25*S,y+150*S,x-30*S,y+215*S],fill=OL,width=14*S); d.line([x+25*S,y+150*S,x+30*S,y+215*S],fill=OL,width=14*S)
    # head
    d.ellipse([x-45*S,y-95*S,x+45*S,y-5*S],fill=sk,outline=OL,width=4*S)
    # hat
    d.ellipse([x-80*S,y-82*S,x+80*S,y-62*S],fill=(214,170,80),outline=OL,width=4*S)
    d.rounded_rectangle([x-42*S,y-125*S,x+42*S,y-70*S],radius=14*S,fill=(214,170,80),outline=OL,width=4*S)
    d.ellipse([x-18*S,y-50*S,x-8*S,y-40*S],fill=OL); d.ellipse([x+8*S,y-50*S,x+18*S,y-40*S],fill=OL)
    if mood=='ok':
        d.arc([x-20*S,y-45*S,x+20*S,y-18*S],20,160,fill=OL,width=4*S)
        # arm with magnifier
        d.line([x+45*S,y+40*S,x+120*S,y+90*S],fill=sk,width=18*S)
        d.ellipse([x+105*S,y+75*S,x+175*S,y+145*S],fill=(210,235,250),outline=OL,width=7*S)
        d.line([x-45*S,y+40*S,x-75*S,y+110*S],fill=sk,width=18*S)
    else:
        d.arc([x-20*S,y-30*S,x+20*S,y-5*S],200,340,fill=OL,width=4*S)
        # hands on head
        d.line([x-50*S,y+30*S,x-70*S,y-60*S],fill=sk,width=18*S); d.line([x+50*S,y+30*S,x+70*S,y-60*S],fill=sk,width=18*S)
        # sweat drop
        d.polygon([(x+60*S,y-100*S),(x+50*S,y-80*S),(x+70*S,y-80*S)],fill=(120,190,240))
        d.ellipse([x+50*S,y-88*S,x+70*S,y-68*S],fill=(120,190,240))
def panel(sick_n,mood,sky,fn):
    im=Image.new('RGB',(W,H),sky); d=ImageDraw.Draw(im)
    if mood=='ok':
        d.ellipse([W-170*S,40*S,W-70*S,140*S],fill=(255,205,60),outline=OL,width=4*S)
    else:
        for cx in (W-200*S,W-120*S):
            for ddx,ddy,rr in [(-40,0,45),(0,-20,55),(45,0,45)]:
                d.ellipse([cx+(ddx-rr)*S,110*S+(ddy-rr)*S,cx+(ddx+rr)*S,110*S+(ddy+rr)*S],fill=(150,155,165),outline=OL,width=3*S)
    d.rectangle([0,300*S,W,H],fill=(176,128,80))
    for k in range(3): d.line([0,(360+k*90)*S,W,(360+k*90)*S],fill=(150,105,62),width=6*S)
    # 10 lettuces: 2 rows of 5 (right side), sick ones spread from the right
    pos=[(320+i*105,(355 if j==0 else 470)) for j in range(2) for i in range(5)]
    order=[5,0,6,1,7,2,8,3,9,4]  # sickness spreads from the farmer side
    sick=set(order[:sick_n])
    for k,(px,py) in enumerate(pos):
        lettuce(d,px*S,py*S,48*S,k in sick,k)
    farmer(d,130*S,330*S,mood)
    d.rectangle([0,0,W-1,H-1],outline=OL,width=8*S)
    im.resize((W//S,H//S),Image.LANCZOS).save(fn,quality=92)
panel(2,'ok',(170,215,245),OUT+'/comic-monday.jpg')
panel(8,'sad',(200,210,220),OUT+'/comic-friday.jpg')
