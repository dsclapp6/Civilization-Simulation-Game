import re, numpy as np
import xml.etree.ElementTree as E
def load(path):
    """One Collada mesh (triangles or polygons): triangle corners as positions (y up, facing +z), uvs (v down) and each corner's strongest joint, plus joint positions."""
    r=E.parse(path).getroot(); ns=r.tag.split('}')[0]+'}'
    src={}
    for s in r.iter(ns+'source'):
        fa=s.find(ns+'float_array')
        if fa is not None and fa.text:
            st=int(s.find('.//'+ns+'accessor').get('stride','1')); src['#'+s.get('id')]=np.array(fa.text.split(),float).reshape(-1,st)
    g=next(r.iter(ns+'geometry')); vs={ '#'+v.get('id'):v.find(ns+'input').get('source') for v in g.iter(ns+'vertices')}
    P=[];T=[];VI=[]
    for t in [*g.iter(ns+'triangles'),*g.iter(ns+'polylist')]:
        inp=t.findall(ns+'input'); n=max(int(i.get('offset')) for i in inp)+1; idx=np.array(t.find(ns+'p').text.split(),int).reshape(-1,n)
        vc=t.find(ns+'vcount')
        if vc is not None: # polygons, cut into fans of triangles
            fan=[]; k=0
            for c in map(int,vc.text.split()): fan+=[x for i in range(1,c-1) for x in (k,k+i,k+i+1)]; k+=c
            idx=idx[fan]
        for i in inp:
            o=int(i.get('offset')); sem=i.get('semantic')
            if sem=='VERTEX': VI.append(idx[:,o]); P.append(src[vs[i.get('source')]][idx[:,o]])
            elif sem=='TEXCOORD' and i.get('set','0')=='0': T.append(src[i.get('source')][idx[:,o]][:,:2])
    P=np.concatenate(P); T=np.concatenate(T); VI=np.concatenate(VI)
    P=np.stack([P[:,0],P[:,2],-P[:,1]],1); T=np.stack([T[:,0],1-T[:,1]],1)
    J=None; joints={}
    sk=r.find('.//'+ns+'skin')
    if sk is not None:
        names=(sk.find('.//'+ns+'Name_array') if sk.find('.//'+ns+'Name_array') is not None else sk.find('.//'+ns+'IDREF_array')).text.split()
        vw=sk.find(ns+'vertex_weights'); vc=np.array(vw.find(ns+'vcount').text.split(),int); v=np.array(vw.find(ns+'v').text.split(),int).reshape(-1,2)
        W=[src[i.get('source')] for i in vw.findall(ns+'input') if i.get('semantic')=='WEIGHT'][0][:,0]
        best=[]; k=0
        for c in vc: q=v[k:k+c]; best.append(names[q[np.argmax(W[q[:,1]])][0]] if c else ''); k+=c
        J=np.array(best)[VI]
    def walk(n,M):
        for c in n.findall(ns+'node'):
            m=c.find(ns+'matrix'); X=M@np.array(m.text.split(),float).reshape(4,4) if m is not None else M
            joints[c.get('name')]=np.array([X[0,3],X[2,3],-X[1,3]]); walk(c,X)
    walk(r.find('.//'+ns+'visual_scene'),np.eye(4))
    if sk is None: # a loose prop: put it where its node stands (some are modelled at another size and scaled there)
        gid='#'+g.get('id')
        def find(n,M):
            for c in n.findall(ns+'node'):
                m=c.find(ns+'matrix'); X=M@np.array(m.text.split(),float).reshape(4,4) if m is not None else M
                if any(i.get('url')==gid for i in c.findall(ns+'instance_geometry')): return X
                f=find(c,X)
                if f is not None: return f
        X=find(r.find('.//'+ns+'visual_scene'),np.eye(4))
        if X is not None:
            Q=np.stack([P[:,0],-P[:,2],P[:,1]],1)@X[:3,:3].T+X[:3,3]; P=np.stack([Q[:,0],Q[:,2],-Q[:,1]],1)
    return P.reshape(-1,3,3),T.reshape(-1,3,2),(J.reshape(-1,3) if J is not None else None),joints
