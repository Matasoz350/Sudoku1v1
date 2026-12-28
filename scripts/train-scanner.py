"""Regenerate the on-device classifier using local print fonts, never user photos.
Run from the repo root with Python, Pillow, numpy, scikit-learn and a font directory.
"""
from PIL import Image, ImageFont, ImageDraw, ImageFilter
from sklearn.svm import LinearSVC
from pathlib import Path
import numpy as np
from random import Random
import sys
rng=Random(72)
fonts=[f for f in sorted(Path(sys.argv[1]).rglob('*.ttf'))
       if not any(s in str(f).lower() for s in ['italic','oblique','caveat','script','math','cormorant','bodoni'])]
X=[];Y=[]
for f in fonts:
    font=ImageFont.truetype(str(f),64)
    for d in range(1,10):
        im=Image.new('L',(100,100))
        ImageDraw.Draw(im).text((50,50),str(d),font=font,fill=255,anchor='mm')
        for _ in range(32):
            a=im.rotate(rng.uniform(-6,6),Image.Resampling.BILINEAR)
            a=a.filter(ImageFilter.GaussianBlur(rng.uniform(.4,2.4)))
            pixel_size=rng.choice([26,38,56,85,100,100])
            a=a.resize((pixel_size,pixel_size),Image.Resampling.BILINEAR)
            a=a.point(lambda v,t=rng.uniform(65,164):255 if v>t else 0)
            if not a.getbbox(): continue
            a=a.crop(a.getbbox())
            if a.height<5: continue
            X.append(np.array(a.resize((12,16),Image.Resampling.BILINEAR)).flatten()/255.)
            Y.append(d)
model=LinearSVC(C=.09,dual=False,random_state=0).fit(X,Y)
print(len(fonts),len(Y),model.score(X,Y))
W=np.c_[model.coef_,model.intercept_]
with open('docs/digit-weights.mjs','w') as fp:
    fp.write('// Linear scores for digits 1–9, trained on synthetic printed numerals.\n// Each row contains 12 × 16 ink weights and a bias, scaled by 1000.\nexport const weights=[\n')
    for row in W:fp.write('  ['+','.join(map(str,np.round(row*1000).astype(int)))+'],\n')
    fp.write('];\n')
