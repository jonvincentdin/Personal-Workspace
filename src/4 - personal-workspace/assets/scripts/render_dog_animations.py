"""Assemble the generated dog cutouts into real splash/helper animations.

The original generated PNG files are never modified. Pillow composites and
animates their positions, scale, rotation and key-pose transitions.
"""
from pathlib import Path
import math, json, subprocess, shutil
from PIL import Image, ImageChops

ROOT=Path(__file__).resolve().parents[1]
OUT=ROOT/'animations'
FPS=25
def clamp(x,a=0,b=1):return max(a,min(b,x))
def ease(x):
 x=clamp(x);return 1-(1-x)**3
def load(dog,stage):
 p=ROOT/dog/'splash'/f'{dog}_splash_{stage}_01.png'
 im=Image.open(p).convert('RGBA')
 box=im.getchannel('A').point(lambda x:255 if x>32 else 0).getbbox()
 return im.crop(box) if box else im
ART={dog:{s:load(dog,s) for s in ['01-enter','02-wave','03-settle']} for dog in ['max','badi']}
def scaled_art(im,height,angle=0):
 size=(max(1,round(im.width*height/im.height)),max(1,round(height)))
 im=im.resize(size,Image.Resampling.LANCZOS)
 return im.rotate(angle,Image.Resampling.BICUBIC,expand=True) if angle else im
def place(canvas,im,cx,baseline,alpha=1):
 if alpha<=0:return
 if alpha<1:
  im=im.copy();im.putalpha(im.getchannel('A').point(lambda a:round(a*alpha)))
 canvas.alpha_composite(im,(round(cx-im.width/2),round(baseline-im.height)))
def pose_mix(t):
 if t<.7:return [('01-enter',1)]
 if t<.95:
  q=ease((t-.7)/.25);return [('01-enter',1-q),('02-wave',q)]
 if t<1.65:return [('02-wave',1)]
 if t<1.95:
  q=ease((t-1.65)/.3);return [('02-wave',1-q),('03-settle',q)]
 return [('03-settle',1)]
def splash_frame(t,w,h):
 im=Image.new('RGBA',(w,h),(0,0,0,0))
 portrait=h>w
 ground=h*(.77 if portrait else .86)
 final={'max':w*(.29 if portrait else .30),'badi':w*(.71 if portrait else .70)}
 heights={'max':h*(.29 if portrait else .47),'badi':h*(.33 if portrait else .53)}
 arrival=ease(t/.72)
 for dog,sign in [('max',-1),('badi',1)]:
  cx=final[dog]+sign*w*.8*(1-arrival)
  bob=(math.sin(t*math.pi*5)*9*(1-arrival)) if t<.72 else 0
  angle=0
  if .95<=t<1.65:angle=math.sin((t-.95)*math.pi*7)*(2.1 if dog=='max' else -2.1)
  if 1.95<=t<2.35:bob=-math.sin((t-1.95)/.4*math.pi)*8
  for pose,opacity in pose_mix(t):
   art=scaled_art(ART[dog][pose],heights[dog],angle)
   place(im,art,cx,ground+bob,opacity)
 return im
def preview_mp4(frames,path,bg):
 path.parent.mkdir(parents=True,exist_ok=True)
 w,h=frames[0].size
 command=['ffmpeg','-v','error','-y','-f','rawvideo','-pix_fmt','rgb24','-s',f'{w}x{h}','-r',str(FPS),'-i','pipe:0','-an','-c:v','libx264','-preset','medium','-crf','20','-pix_fmt','yuv420p','-movflags','+faststart',str(path)]
 proc=subprocess.Popen(command,stdin=subprocess.PIPE)
 for f in frames:
  b=Image.new('RGBA',f.size,bg);b.alpha_composite(f)
  proc.stdin.write(b.convert('RGB').tobytes())
 proc.stdin.close()
 if proc.wait()!=0:raise RuntimeError('ffmpeg encoding failed')
def save_animation(frames,path,loop=False,gif_size=None):
 path.parent.mkdir(parents=True,exist_ok=True)
 dur=round(1000/FPS)
 frames[0].save(path.with_suffix('.webp'),format='WEBP',save_all=True,append_images=frames[1:],duration=dur,loop=0 if loop else 1,quality=86,method=4)
 # GIF is a compatibility export; WebP is preferred for soft alpha edges.
 gif=[]
 for f in frames:
  if gif_size:f=f.resize(gif_size,Image.Resampling.LANCZOS)
  a=f.getchannel('A');p=f.convert('RGB').quantize(colors=255,method=Image.Quantize.MEDIANCUT)
  p.paste(255,mask=a.point(lambda x:255 if x<96 else 0))
  p.info['transparency']=255;gif.append(p)
 options={'loop':0} if loop else {}
 gif[0].save(path.with_suffix('.gif'),save_all=True,append_images=gif[1:],duration=dur,disposal=2,transparency=255,optimize=False,**options)

outputs=[]
for layout,w,h in [('desktop',960,720),('mobile',720,960)]:
 frames=[splash_frame(i/FPS,w,h) for i in range(75)]
 dest=OUT/'splash-screen'/f'max-badi_splash_intro_{layout}_01'
 save_animation(frames,dest,gif_size=(480,360) if layout=='desktop' else (360,480))
 for theme,bg in [('light',(245,247,251,255)),('dark',(16,24,39,255))]:
  preview_mp4(frames,OUT/'splash-screen'/'previews'/f'max-badi_splash_intro_{layout}_{theme}_01.mp4',bg)
 frames[-1].save(OUT/'splash-screen'/f'max-badi_splash_poster_{layout}_01.png')
 # Review stills show the actual animated frame sequence, not new artwork.
 check=OUT/'splash-screen'/'review-frames'/layout
 check.mkdir(parents=True,exist_ok=True)
 for idx in [10,20,30,45,60,74]:frames[idx].save(check/f'frame_{idx:03d}.png')
 outputs.extend([str(dest.with_suffix('.webp')),str(dest.with_suffix('.gif'))])
 print(json.dumps({'animation':layout,'frames':len(frames),'seconds':3,'saved':True}),flush=True)

for dog in ['max','badi']:
 frames=[]
 for i in range(50):
  t=i/FPS
  im=Image.new('RGBA',(384,384),(0,0,0,0))
  art=scaled_art(ART[dog]['03-settle'],300+math.sin(t*math.pi)*3,math.sin(t*math.pi)*.8)
  place(im,art,192,350-math.sin(t*math.pi)*3)
  frames.append(im)
 dest=OUT/'helper-loops'/f'{dog}_helper_idle_loop_01'
 save_animation(frames,dest,loop=True,gif_size=(256,256))
 outputs.extend([str(dest.with_suffix('.webp')),str(dest.with_suffix('.gif'))])
 print(json.dumps({'animation':dog+'-idle','frames':len(frames),'seconds':2,'saved':True}),flush=True)

(OUT/'animation_manifest.json').write_text(json.dumps({'fps':FPS,'splash_seconds':3,'helper_loop_seconds':2,'technique':'2D cutout compositing: entrance translation, pose crossfades, gentle rocking and settle; original PNG artwork unchanged.','alpha':'WebP has full alpha; GIF has palette transparency; MP4 previews have a fixed light or dark background.','files':[str(Path(p).relative_to(ROOT)) for p in outputs]},indent=2))
print(json.dumps({'complete':True,'animated_formats':len(outputs),'mp4_previews':4}),flush=True)
