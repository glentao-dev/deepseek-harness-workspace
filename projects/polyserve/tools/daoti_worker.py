#!/usr/bin/env python3
"""Run DaoTi V53 symbolic inference for one gua and print a JSON line (POLYSERVE_JSON:{...})."""
import argparse, json, sys, os
ap = argparse.ArgumentParser()
ap.add_argument('--repo', required=True); ap.add_argument('--weights', required=True)
ap.add_argument('--gua', default='乾'); ap.add_argument('--method', default='traditional'); ap.add_argument('--question', default='')
a = ap.parse_args()
sys.path.insert(0, a.repo)
import torch
from daoti.inference import load_daoti, predict, generate_response, GUA_64
PALACE=['乾宫','坤宫','震宫','巽宫','坎宫','离宫','艮宫','兑宫']
TIANGAN=['甲','乙','丙','丁','戊','己','庚','辛','壬','癸']
DIZHI=['子','丑','寅','卯','辰','巳','午','未','申','酉','戌','亥']
LIUQIN=['父母','兄弟','子孙','妻财','官鬼','空亡']
LIUSHEN=['青龙','朱雀','勾陈','螣蛇','白虎','玄武']
WANGXIANG=['旺','相','休','囚','死']; WUXING=['金','木','水','火','土']
def find_gua(name):
    for i, g in enumerate(GUA_64):
        if g == name or g.startswith(name) or (name + '卦') in g: return i
    for i, g in enumerate(GUA_64):
        if name in g: return i
    return 0
gua_idx = find_gua(a.gua)
model = load_daoti(a.weights, device='cpu')
torch.manual_seed(0)
text_ids = torch.randint(1, 100, (1, 256), dtype=torch.long)
res = predict(model, text_ids, gua_idx=gua_idx, method=a.method, device='cpu')
yao = (torch.sigmoid(res['biangua_yao']) > 0.5).int().tolist()
structured = {
  'gua': GUA_64[gua_idx], 'method': a.method,
  'palace': PALACE[int(res['palace'].argmax())], 'palace_confidence': round(float(torch.softmax(res['palace'], -1).max()), 4),
  'liuqin': LIUQIN[int(res['liuqin'].argmax())], 'liushen': LIUSHEN[int(res['liushen'].argmax())],
  'ganzhi': TIANGAN[int(res['tiangan'].argmax())] + DIZHI[int(res['dizhi'].argmax())],
  'wangxiang': WANGXIANG[int(res['wangxiang'].argmax())],
  'palace_wuxing': WUXING[int(res['palace_wuxing'].argmax())], 'zhi_wuxing': WUXING[int(res['dizhi_wuxing'].argmax())],
  'moving_yao': [i+1 for i, v in enumerate(yao[0] if isinstance(yao[0], list) else yao) if v],
  'coherence': round(float(res.get('coherence', 0.0)), 4), 'params': sum(p.numel() for p in model.parameters()),
}
try:
    rag = generate_response(model, text_ids, gua_idx=gua_idx, method=a.method, device='cpu')
    rag_text = rag.get('response', '') if isinstance(rag, dict) else str(rag)
except Exception as e:
    rag_text = '(generate_response failed: %s)' % e
lines = [f"卦象: {structured['gua']}（方法 {a.method}）", f"八宫: {structured['palace']} 置信度 {structured['palace_confidence']}",
         f"六亲: {structured['liuqin']} | 六神: {structured['liushen']} | 干支: {structured['ganzhi']} | 旺相: {structured['wangxiang']}",
         f"动爻: {structured['moving_yao']} | 相干性: {structured['coherence']}"]
out = {'structured': structured, 'rag': rag_text, 'summary': '\n'.join(lines) + '\n\n' + rag_text, 'note': 'DaoTi V53 公开权重仅支持卦象符号推理；文本 token 为随机占位（seed=0），不作为文本理解依据。'}
print('POLYSERVE_JSON:' + json.dumps(out, ensure_ascii=False))
