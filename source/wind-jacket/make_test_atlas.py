"""Generate an original asymmetric artwork test fixture on the calibrated template."""
import json,sys
from pathlib import Path
d=json.load(open(sys.argv[1])); out=Path(sys.argv[2])
colors={'torso':'#344454','wearerLeftSleeve':'#a95d39','wearerRightSleeve':'#366b5a','collar':'#6f608e','collarLeftHalf':'#6f608e','collarRightHalf':'#6f608e','collarBackVisible':'#52486b','innerRearHem':'#263440'}
lines=['<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 437.1 280.63">','<defs>']
for view,r in d['views'].items():
 for name,path in r['regionPaths'].items():
  lines.append(f'<clipPath id="{view}-{name}"><path d="{path}"/></clipPath>')
lines.append('</defs>')
for view,r in d['views'].items():
 for name,path in r['regionPaths'].items():
  lines.append(f'<path d="{path}" fill="{colors[name]}"/>')
  if name=='torso':
   x=104 if view=='front' else 330
   lines.append(f'<g clip-path="url(#{view}-{name})" fill="#e1dfce" font-family="DejaVu Sans" text-anchor="middle" font-weight="bold">')
   lines.append(f'<text x="{x}" y="106" font-size="21">{view.upper()}</text>')
   lines.append(f'<text x="{x}" y="120" font-size="5">TEMPLATE CALIBRATION</text>')
   lines.append(f'<path d="M{x-60} 160H{x+60} M{x-60} 166H{x+60}" stroke="#e1dfce" stroke-width="2"/>')
   lines.append(f'<text x="{x}" y="209" font-size="8">HEM ALIGNMENT</text></g>')
  elif 'Sleeve' in name:
   x= (187 if name=='wearerLeftSleeve' else 21) if view=='front' else (245 if name=='wearerLeftSleeve' else 415)
   label='L' if name=='wearerLeftSleeve' else 'R'
   lines.append(f'<g clip-path="url(#{view}-{name})" fill="#f3e8ce" font-family="DejaVu Sans" font-weight="bold">')
   lines.append(f'<text transform="translate({x-1} 142) rotate(-90)" text-anchor="middle" font-size="10">{view.upper()} {label}</text>')
   lines.append(f'<path d="M{x-28} 201 L{x+28} 185 M{x-28} 214 L{x+28} 198" stroke="#f3e8ce" stroke-width="4"/>')
   lines.append('</g>')
lines.append('</svg>');out.write_text('\n'.join(lines))
