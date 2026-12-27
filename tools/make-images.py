# Made src/img: court figures cropped from github.com/notpeter/vector-playing-cards (public domain), rendered 700px wide
# to /tmp/art/JC.png and so on, plus felt and leather textures.
from PIL import Image, ImageEnhance, ImageChops, ImageFilter
import numpy as np
out='/home/user/poker/src/img/'
for r in 'JQK':
    for s in 'CDHS':
        im=Image.open(f'/tmp/art/{r}{s}.png').convert('RGB')
        # inside of the printed frame
        im=im.crop((99,100,601,918))
        a=np.asarray(im).astype(np.float32)/255
        g=a.mean(2,keepdims=True); a=g+(a-g)*.62                 # quieter inks
        a=a*np.array([1.0,.985,.95])*.985                          # ivory paper
        a=.06+a*.94
        im=Image.fromarray((np.clip(a,0,1)*255).astype('uint8')).resize((300,489),Image.LANCZOS)
        im.save(out+f'{r}{s}.webp',quality=62,method=6)
rng=np.random.default_rng(4)
def tile(n,kx,ky,alpha,name):
    x=rng.normal(size=(n,n)); f=np.fft.fft2(x); u=np.fft.fftfreq(n)[None,:];v=np.fft.fftfreq(n)[:,None]
    f*=np.exp(-((u*kx)**2+(v*ky)**2)*20); x=np.fft.ifft2(f).real; x/=x.std()
    o=np.zeros((n,n,4),'uint8'); o[...,:3]=np.where(x>0,255,0)[...,None]; o[...,3]=np.clip(abs(x)*alpha,0,70)
    Image.fromarray(o).save(out+name,quality=55,method=6,alpha_quality=60)
tile(180,.55,.55,9,'felt.webp'); tile(160,1.3,1.3,12,'leather.webp')
