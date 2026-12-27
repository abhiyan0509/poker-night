# Made src/sounds.js from Kenney's Casino Audio pack (CC0, kenney.nl). Set A to the folder with the .ogg files; needs ffmpeg and /tmp/s.
import subprocess,numpy as np,base64,wave
A='/home/user/csprance/gecs/example_card_game/assets/Audio/';R=44100
def load(n,pitch=1):
    x=np.frombuffer(subprocess.run(['ffmpeg','-v','error','-i',A+n+'.ogg','-f','f32le','-ac','1','-ar',str(R),'-'],capture_output=True).stdout,np.float32).astype(float)
    return np.interp(np.arange(0,len(x),pitch),np.arange(len(x)),x) if pitch!=1 else x
def make(n,pitch,low,high,level,out,maxlen=.6,knee=.4):
    x=load(n,pitch);X=np.fft.rfft(x,len(x)+4096);f=np.fft.rfftfreq(len(x)+4096,1/R)
    X*=1/np.sqrt(1+(f/high)**6)*(1/np.sqrt(1+(low/np.maximum(f,1))**4)); x=np.fft.irfft(X)[:len(x)]
    k=np.hanning(int(.012*R));k/=k.sum();env=np.sqrt(np.convolve(x*x,k,'same')+1e-12)
    # round off the hard attack: anything above 40% of the loudest moment is held back
    th=knee*env.max();g=np.where(env>th,(th/env)**(.65 if knee>.2 else .8),1);x*=g;env*=g
    on=np.where(env>.06*env.max())[0];a,b=max(0,on[0]-int(.008*R)),min(len(x),on[-1]+int(.05*R));x=x[a:min(b,a+int(maxlen*R))].copy();env=env[a:a+len(x)]
    i=int(.008*R);x[:i]*=np.sin(np.linspace(0,np.pi/2,i))**2;o=min(len(x)//2,int(.09*R));x[-o:]*=np.cos(np.linspace(0,np.pi/2,o))**2
    x*=level/env.max();x=np.clip(x,-.95,.95)
    w=wave.open(f'/tmp/s/{out}.wav','wb');w.setnchannels(1);w.setsampwidth(2);w.setframerate(R);w.writeframes((x*32767).astype('<i2').tobytes());w.close()
    subprocess.run(['ffmpeg','-v','error','-y','-i',f'/tmp/s/{out}.wav','-c:a','libmp3lame','-b:a','64k','-write_xing','0','-map_metadata','-1',f'/tmp/s/{out}.mp3'],check=True)
subprocess.run('rm -f /tmp/s/*',shell=True)
make('card-slide-1',1,150,2600,.10,'slide1',.42,.1);make('card-slide-2',1,150,2600,.10,'slide2',.42,.1);make('card-slide-3',1,150,2600,.10,'slide3',.42,.1)
make('card-shove-4',1,130,1900,.07,'fold',.45,.15)
make('chip-lay-1',.62,250,3300,.085,'chip1');make('chips-stack-3',.62,250,3300,.085,'chip2');make('chip-lay-2',.55,250,3300,.075,'chip3')
make('chips-handle-5',.75,250,2800,.085,'win',1.0);make('chip-lay-3',1,160,1300,.13,'tap')
names=['slide1','slide2','slide3','fold','chip1','chip2','chip3','win','tap']
open('/home/user/poker/src/sounds.js','w').write("/* Recorded card and chip sounds from Kenney's Casino Audio pack (CC0, kenney.nl), softened for this game. */\nglobalThis.SOUNDS = {\n"+',\n'.join(f"  {n}: '{base64.b64encode(open(f'/tmp/s/{n}.mp3','rb').read()).decode()}'" for n in names)+"\n};\n")
