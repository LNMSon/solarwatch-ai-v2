"""Production inference: NumPy trees and optional CPU ONNX, no training imports."""
import hashlib,json,math
from pathlib import Path
import numpy as np
from .features import NAMES,CHANNELS,extract,normalize

PRODUCTION=Path(__file__).resolve().parents[1]/'ml/artifacts/production'

def tree_raw(trees,x):
    total=0.
    for node in trees:
        while 'leaf_value' not in node:
            node=node['left_child'] if x[node['split_feature']]<=node['threshold'] else node['right_child']
        total+=node['leaf_value']
    return 1/(1+math.exp(-total))

class Runtime:
    def __init__(self,root=PRODUCTION):
        cfg=self.cfg=json.loads((root/'bundle.json').read_bytes());self.sessions=[];self.trees=None
        if cfg['features']!=list(NAMES) or cfg['channels']!=list(CHANNELS) or cfg['version']!='solarwatch-v2.0-op' or cfg['coverage']!=[48,1008]:raise ValueError('feature contract mismatch')
        for n,h in cfg['sha256'].items():
            if Path(n).name!=n or hashlib.sha256((root/n).read_bytes()).hexdigest()!=h:raise ValueError('model artifact mismatch')
            if n.endswith('.onnx'):
                import onnxruntime as ort
                opts=ort.SessionOptions();opts.intra_op_num_threads=1;opts.inter_op_num_threads=1;self.sessions.append(ort.InferenceSession(str(root/n),sess_options=opts,providers=['CPUExecutionProvider']))
            elif n=='trees.json':self.trees=json.loads((root/n).read_bytes())
    def predict(self,tab,seq):
        c=self.cfg; x=normalize(tab,np.array(c['mu']),np.array(c['sd']));s=normalize(seq,np.array(c['cm'])[:,None],np.array(c['cs'])[:,None]);tree=tree_raw(self.trees,x) if self.trees is not None else 0.; ps=[float(r.run(None,{'tab':x[None],'seq':s[None]})[0].item()) for r in self.sessions]; ps=1/(1+np.exp(-np.array(ps))) if ps else np.array([0.]);alpha,beta=c['calibration'];weight=c['weight']
        def cal(a):
            a=np.clip(a,1e-7,1-1e-7);return 1/(1+np.exp(-alpha-beta*np.log(a/(1-a))))
        components=cal((1-weight)*tree+weight*ps);p=float(cal((1-weight)*tree+weight*ps.mean()));return p,min(p,float(min(components))),max(p,float(max(components)))
