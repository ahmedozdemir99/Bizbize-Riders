import sys,json,gzip,pathlib
features=json.load(open(sys.argv[1]))['features']
out=[]
for f in features:
 g=f['geometry'];p=f['properties'];name=p['ad']
 if name=='Rize merkezi': name='Rize Merkez'
 polys=[g['coordinates']] if g['type']=='Polygon' else g['coordinates']
 xs=[];ys=[];result=[]
 for poly in polys:
  rings=[]
  for ring in poly:
   coords=[]
   for a,b,*_ in ring:
    xy=(round(a*100000),round(b*100000))
    if not coords or coords[-1]!=xy:coords.append(xy)
   if len(coords)<4:continue
   xs.extend(x for x,y in coords);ys.extend(y for x,y in coords)
   prev=(0,0);deltas=[]
   for x,y in coords:
    deltas.extend([x-prev[0],y-prev[1]])
    prev=(x,y)
   rings.append(deltas)
  if rings:result.append(rings)
 if result:out.append([p['duzeyKodu'],name,[min(xs),min(ys),max(xs),max(ys)],result])
assert len(out)==973
raw=json.dumps(out,separators=(',',':'),ensure_ascii=False).encode()
pathlib.Path(sys.argv[2]).write_bytes(gzip.compress(raw,compresslevel=9,mtime=0))
print(len(raw),len(gzip.compress(raw,compresslevel=9,mtime=0)))
