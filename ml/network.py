"""Small gated dilated residual temporal network; training-only module."""
import torch
from torch import nn
from torch.nn import functional as F

class Block(nn.Module):
    def __init__(self,width,d):
        super().__init__(); self.conv=nn.Conv1d(width,width*2,3,dilation=d); self.norm=nn.GroupNorm(1,width);self.drop=nn.Dropout(.12);self.pad=2*d
    def forward(self,x):
        a,b=self.conv(F.pad(x,(self.pad,0))).chunk(2,1); return x+self.drop(self.norm(F.gelu(a)*torch.sigmoid(b)))

class Net(nn.Module):
    def __init__(self,ntab):
        super().__init__();w=16;self.temporal=nn.Sequential(nn.Conv1d(5,w,1),*(Block(w,d) for d in (1,2,4,8,16)));self.head=nn.Sequential(nn.Linear(2*w+ntab,32),nn.GELU(),nn.Dropout(.15),nn.Linear(32,1))
    def forward(self,tab,seq):
        z=self.temporal(seq);return self.head(torch.cat((tab,z.mean(2),z.amax(2)),1)).flatten()
