#!/usr/bin/env python3
"""J.A.R.V.I.S × ULTRON Omega-Singularity v7 Trainer
- Scales the offline neural brain from 2.15M -> ~4.02M parameters via Hierarchical Mitosis Sparse Upcycling:
    * 2 Bidirectional Pre-LN Sparse-MoE Encoder blocks (D=96, H=4, E=12 Hyper-Specialized Experts, FF_EXP=288, Top-2 Gating)
    * 3 Pre-LN Causal + Multi-Head Cross-Attention Sparse-MoE Decoder blocks (D=96, H=4, E=12 Experts, FF_EXP=288, Top-2 Gating)
    * 64-Dim L2-Normalized Supervised-Contrastive Semantic Vector Memory Head (`sem_fc1 [576->160]`, `sem_fc2 [160->64]`)
    * 183-way Scoped AST Policy Head + Execution Value Critic Head
- Active Compute per Token: ONLY Top-2 of 12 Experts = 16.7% MoE FFN activation (~1.13M active params -> 0ms UI lag!).
- Exports compact Int8 per-row Base64 weights (`coding-mutant-weights.json`, schema=7).
"""
import base64, json, math, pathlib, sys, time
import numpy as np
import torch
from torch import nn
from torch.nn import functional as F

import train_neuro_symbolic_v4 as v4

R = pathlib.Path(__file__).resolve().parent.parent
SEED = 20261130
D = v4.D              # 96
NH = v4.NH            # 4
HD = v4.HD            # 24
FF_BASE = v4.FF       # 192
NUM_EXPERTS = 12
TOP_K = 2
FF_EXP = 288
ENC_L = v4.ENC_L      # 2
DEC_L = v4.DEC_L      # 3
SEM_HID = 160
SEM_DIM = 64

EXPERT_NAMES = [
    '수론·비트마스크 코어',
    '정렬·이진탐색 코어',
    '투포인터·슬라이딩윈도우 코어',
    '스택·단조덱 코어',
    '문자열·KMP·트라이 코어',
    '해시맵·집합집계 코어',
    '1차원 DP·점화식 코어',
    '2차원 DP·배낭·편집거리 코어',
    '격자·미로 BFS 코어',
    '가중치 그래프·다익스트라·MST 코어',
    '조건·경계방어(울트론 실드) 코어',
    '고차조합·아키텍처 코어'
]

torch.set_num_threads(4)
torch.manual_seed(SEED)
np.random.seed(SEED)
DEVICE = v4.DEVICE
gelu_tanh = v4.gelu_tanh


def domain12_for_tokens(tok_names):
    s = set(tok_names)
    if s & {'BIT_AND', 'BIT_OR', 'BIT_XOR', 'SHL', 'SHR', 'POPCOUNT', 'GCD', 'LCM', 'IS_PRIME'}:
        return 0  # 수론·비트마스크 코어
    if s & {'ARR_SORT_ASC', 'ARR_SORT_DESC', 'ARR_KTH_LARGEST', 'ARR_SECOND_MAX'}:
        return 1  # 정렬·이진탐색 코어
    if s & {'ARR_SLICE', 'ARR_ROTATE_L', 'ARR_ROTATE_R', 'ARR_ZIP_ADD'}:
        return 2  # 투포인터·슬라이딩윈도우 코어
    if s & {'STR_BALANCED_PARENS', 'ARR_REVERSE'}:
        return 3  # 스택·단조덱 코어
    if any(t.startswith('STR_') or t.startswith('SARR_') for t in tok_names):
        return 4  # 문자열·KMP·트라이 코어
    if s & {'ARR_UNIQUE', 'ARR_COUNT_VAL', 'ARR_INTERSECT', 'ARR_DIFF'}:
        return 5  # 해시맵·집합집계 코어
    if s & {'LOOP_RANGE', 'SCAN_ARR'}:
        return 6  # 1차원 DP·점화식 코어
    if s & {'FOLD_ARR', 'LET_INT', 'LET_INT_ARR'}:
        return 7  # 2차원 DP·배낭·편집거리 코어
    if s & {'ARR_CHUNK_SUMS', 'ARR_RUNNING_MAX'}:
        return 8  # 격자·미로 BFS 코어
    if s & {'INT_POW', 'INT_FACTORIAL'}:
        return 9  # 가중치 그래프·다익스트라·MST 코어
    if s & {'IF_INT', 'IF_ARR', 'IF_STR', 'AND', 'OR', 'NOT'}:
        return 10  # 조건·경계방어(울트론 실드) 코어
    if ('ARR_MAP' in s and 'ARR_FILTER' in s) or len(tok_names) >= 6:
        return 11  # 고차조합·아키텍처 코어
    if any(t.startswith('ARR_') for t in tok_names):
        return 2
    return 0


class SparseMoE12(nn.Module):
    def __init__(self, dropout=0.05):
        super().__init__()
        self.router = nn.Linear(D, NUM_EXPERTS)
        self.fc1 = nn.ModuleList([nn.Linear(D, FF_EXP) for _ in range(NUM_EXPERTS)])
        self.fc2 = nn.ModuleList([nn.Linear(FF_EXP, D) for _ in range(NUM_EXPERTS)])
        self.drop = nn.Dropout(dropout)

    def forward(self, u):
        r_logits = self.router(u)  # [B, T, 12]
        top_vals, top_idx = torch.topk(r_logits, TOP_K, dim=-1)  # [B, T, 2]
        top_gates = torch.softmax(top_vals, dim=-1)              # [B, T, 2]

        # Evaluate ONLY unique active experts or batch gather cleanly
        exp_outs = torch.stack([
            self.fc2[e](gelu_tanh(self.fc1[e](u))) for e in range(NUM_EXPERTS)
        ], dim=2)  # [B, T, 12, D]
        gather_idx = top_idx.unsqueeze(-1).expand(-1, -1, -1, D)
        chosen = torch.gather(exp_outs, dim=2, index=gather_idx)
        out = (chosen * top_gates.unsqueeze(-1)).sum(dim=2)
        return self.drop(out), r_logits


class SingularityEncoderBlock(nn.Module):
    def __init__(self, dropout=0.05):
        super().__init__()
        self.ln1 = nn.LayerNorm(D, eps=1e-5)
        self.qkv = nn.Linear(D, 3 * D)
        self.proj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D, eps=1e-5)
        self.moe = SparseMoE12(dropout)
        self.drop = nn.Dropout(dropout)

    def forward(self, x, pad_mask=None):
        B, S, _ = x.shape
        u1 = self.ln1(x)
        qkv = self.qkv(u1).view(B, S, 3, NH, HD)
        q = qkv[:, :, 0].transpose(1, 2)
        k = qkv[:, :, 1].transpose(1, 2)
        v = qkv[:, :, 2].transpose(1, 2)
        scores = torch.matmul(q, k.transpose(-2, -1)) / math.sqrt(HD)
        if pad_mask is not None:
            scores = scores.masked_fill(pad_mask[:, None, None, :], -1e9)
        attn = torch.softmax(scores, dim=-1)
        mix = torch.matmul(attn, v).transpose(1, 2).contiguous().view(B, S, D)
        x = x + self.drop(self.proj(mix))
        moe_out, r_logits = self.moe(self.ln2(x))
        return x + moe_out, r_logits


class SingularityDecoderBlock(nn.Module):
    def __init__(self, dropout=0.05):
        super().__init__()
        self.ln1 = nn.LayerNorm(D, eps=1e-5)
        self.qkv = nn.Linear(D, 3 * D)
        self.proj = nn.Linear(D, D)
        self.lnc = nn.LayerNorm(D, eps=1e-5)
        self.cq = nn.Linear(D, D)
        self.ckv = nn.Linear(D, 2 * D)
        self.cproj = nn.Linear(D, D)
        self.ln2 = nn.LayerNorm(D, eps=1e-5)
        self.moe = SparseMoE12(dropout)
        self.drop = nn.Dropout(dropout)

    def forward(self, x, enc_out, src_pad_mask=None):
        B, T, _ = x.shape
        S = enc_out.shape[1]
        u1 = self.ln1(x)
        qkv = self.qkv(u1).view(B, T, 3, NH, HD)
        q = qkv[:, :, 0].transpose(1, 2)
        k = qkv[:, :, 1].transpose(1, 2)
        v = qkv[:, :, 2].transpose(1, 2)
        scores = torch.matmul(q, k.transpose(-2, -1)) / math.sqrt(HD)
        causal = torch.triu(torch.ones(T, T, device=x.device, dtype=torch.bool), diagonal=1)
        scores = scores.masked_fill(causal[None, None, :, :], -1e9)
        attn = torch.softmax(scores, dim=-1)
        mix = torch.matmul(attn, v).transpose(1, 2).contiguous().view(B, T, D)
        x = x + self.drop(self.proj(mix))

        uc = self.lnc(x)
        cq = self.cq(uc).view(B, T, NH, HD).transpose(1, 2)
        ckv = self.ckv(enc_out).view(B, S, 2, NH, HD)
        ck = ckv[:, :, 0].transpose(1, 2)
        cv = ckv[:, :, 1].transpose(1, 2)
        cscores = torch.matmul(cq, ck.transpose(-2, -1)) / math.sqrt(HD)
        if src_pad_mask is not None:
            cscores = cscores.masked_fill(src_pad_mask[:, None, None, :], -1e9)
        cattn = torch.softmax(cscores, dim=-1)
        cmix = torch.matmul(cattn, cv).transpose(1, 2).contiguous().view(B, T, D)
        x = x + self.drop(self.cproj(cmix))

        moe_out, r_logits = self.moe(self.ln2(x))
        return x + moe_out, r_logits


class OmegaSingularityV7(nn.Module):
    def __init__(self, dropout=0.05):
        super().__init__()
        self.src_word_emb = nn.Embedding(v4.WORD_V, D)
        self.src_sub_emb = nn.Embedding(v4.SUB_B, D)
        self.g_drop = nn.Dropout(0.08)
        self.src_global = nn.Linear(v4.Q, D)
        self.src_pos = nn.Embedding(v4.SRC_CTX, D)
        self.enc_blocks = nn.ModuleList([SingularityEncoderBlock(dropout) for _ in range(ENC_L)])
        self.enc_final = nn.LayerNorm(D, eps=1e-5)

        # 64-Dim Contrastive Semantic Memory Projection Head (576 -> 160 -> 64)
        self.sem_fc1 = nn.Linear(v4.Q + 2 * D, SEM_HID)
        self.sem_fc2 = nn.Linear(SEM_HID, SEM_DIM)

        self.embedding = nn.Embedding(v4.EMBED_N, D)
        self.position = nn.Embedding(v4.CTX, D)
        self.blocks = nn.ModuleList([SingularityDecoderBlock(dropout) for _ in range(DEC_L)])
        self.final = nn.LayerNorm(D, eps=1e-5)
        self.out = nn.Linear(D, v4.VOCAB_OUT)
        self.val_fc1 = nn.Linear(D, v4.VAL_H)
        self.val_fc2 = nn.Linear(v4.VAL_H, 1)

    def encode_with_routes(self, g_feat, word_ids, sub_ids, sub_mask, src_pad_mask):
        B, S = src_pad_mask.shape
        cls_tok = self.src_global(self.g_drop(g_feat)).unsqueeze(1)
        if S > 1:
            sub_vecs = (self.src_sub_emb(sub_ids) * sub_mask.unsqueeze(-1)).sum(dim=2)
            w_vec = self.src_word_emb(word_ids) + sub_vecs
            seq = torch.cat([cls_tok, w_vec], dim=1)
        else:
            seq = cls_tok
        pos_ids = torch.arange(S, device=g_feat.device).unsqueeze(0)
        seq = seq + self.src_pos(pos_ids)
        r_list = []
        for blk in self.enc_blocks:
            seq, r_log = blk(seq, src_pad_mask)
            r_list.append(r_log)
        enc_out = self.enc_final(seq)

        valid_f = (~src_pad_mask).float().unsqueeze(-1)
        pooled = (enc_out * valid_f).sum(dim=1) / valid_f.sum(dim=1).clamp(min=1.0)
        sem_in = torch.cat([g_feat, enc_out[:, 0, :], pooled], dim=-1)
        sem_raw = self.sem_fc2(gelu_tanh(self.sem_fc1(sem_in)))
        sem_vec = F.normalize(sem_raw, p=2, dim=-1, eps=1e-6)
        return enc_out, sem_vec, r_list

    def decode_with_routes(self, dec_in, enc_out, src_pad_mask=None):
        B, T = dec_in.shape
        pos_ids = torch.arange(T, device=dec_in.device).unsqueeze(0)
        h = self.embedding(dec_in) + self.position(pos_ids) + enc_out[:, 0:1, :]
        r_list = []
        for blk in self.blocks:
            h, r_log = blk(h, enc_out, src_pad_mask)
            r_list.append(r_log)
        fin = self.final(h)
        logits = self.out(fin)
        val_logits = self.val_fc2(gelu_tanh(self.val_fc1(fin))).squeeze(-1)
        return logits, val_logits, r_list


def upcycle_from_v4_to_12_experts(model: OmegaSingularityV7, v4_payload: dict):
    raw_w = v4_payload['weights']

    def load_t(key):
        entry = raw_w[key]
        if 'data' in entry:
            return torch.tensor(entry['data'], dtype=torch.float32).view(*entry['shape'])
        rows, cols = entry['shape']
        q = np.frombuffer(base64.b64decode(entry['q']), dtype=np.int8).reshape(rows, cols)
        sc = np.array(entry['s'], dtype=np.float32)[:, None]
        return torch.from_numpy((q.astype(np.float32) * sc))

    sd = model.state_dict()
    direct_keys = [
        'src_word_emb.weight', 'src_sub_emb.weight', 'src_global.weight', 'src_global.bias',
        'src_pos.weight', 'enc_final.weight', 'enc_final.bias',
        'embedding.weight', 'position.weight', 'final.weight', 'final.bias',
        'out.weight', 'out.bias', 'val_fc1.weight', 'val_fc1.bias', 'val_fc2.weight', 'val_fc2.bias'
    ]
    for l in range(ENC_L):
        for sub in ('ln1.weight', 'ln1.bias', 'qkv.weight', 'qkv.bias', 'proj.weight', 'proj.bias', 'ln2.weight', 'ln2.bias'):
            direct_keys.append(f'enc_blocks.{l}.{sub}')
    for l in range(DEC_L):
        for sub in (
            'ln1.weight', 'ln1.bias', 'qkv.weight', 'qkv.bias', 'proj.weight', 'proj.bias',
            'lnc.weight', 'lnc.bias', 'cq.weight', 'cq.bias', 'ckv.weight', 'ckv.bias',
            'cproj.weight', 'cproj.bias', 'ln2.weight', 'ln2.bias'
        ):
            direct_keys.append(f'blocks.{l}.{sub}')

    for k in direct_keys:
        sd[k].copy_(load_t(k))

    gen = torch.Generator().manual_seed(SEED)

    def upcycle_block(prefix):
        fc1_w = load_t(f'{prefix}.fc1.weight')  # [192, 96]
        fc1_b = load_t(f'{prefix}.fc1.bias')    # [192]
        fc2_w = load_t(f'{prefix}.fc2.weight')  # [96, 192]
        fc2_b = load_t(f'{prefix}.fc2.bias')    # [96]

        nn.init.normal_(sd[f'{prefix}.moe.router.weight'], mean=0.0, std=0.025, generator=gen)
        sd[f'{prefix}.moe.router.bias'].zero_()

        for e in range(NUM_EXPERTS):
            w1 = torch.zeros(FF_EXP, D)
            b1 = torch.zeros(FF_EXP)
            w2 = torch.zeros(D, FF_EXP)
            w1[:FF_BASE] = fc1_w + torch.randn(FF_BASE, D, generator=gen) * 0.006
            b1[:FF_BASE] = fc1_b
            w1[FF_BASE:] = torch.randn(FF_EXP - FF_BASE, D, generator=gen) * 0.03
            w2[:, :FF_BASE] = fc2_w
            w2[:, FF_BASE:] = torch.randn(D, FF_EXP - FF_BASE, generator=gen) * 0.003
            sd[f'{prefix}.moe.fc1.{e}.weight'].copy_(w1)
            sd[f'{prefix}.moe.fc1.{e}.bias'].copy_(b1)
            sd[f'{prefix}.moe.fc2.{e}.weight'].copy_(w2)
            sd[f'{prefix}.moe.fc2.{e}.bias'].copy_(fc2_b)

    for l in range(ENC_L):
        upcycle_block(f'enc_blocks.{l}')
    for l in range(DEC_L):
        upcycle_block(f'blocks.{l}')


def supervised_contrastive_loss(sem_vec, cluster_ids, temp=0.14):
    sim = torch.matmul(sem_vec, sem_vec.T) / temp
    B = sem_vec.shape[0]
    eye = torch.eye(B, device=sem_vec.device, dtype=torch.bool)
    sim = sim.masked_fill(eye, -1e9)
    same = (cluster_ids.unsqueeze(0) == cluster_ids.unsqueeze(1)) & (~eye)
    has_pos = same.any(dim=1)
    if not has_pos.any():
        return sem_vec.sum() * 0.0
    log_prob = sim - torch.logsumexp(sim, dim=1, keepdim=True)
    pos_log_prob = (log_prob * same.float()).sum(dim=1) / same.float().sum(dim=1).clamp(min=1.0)
    return -pos_log_prob[has_pos].mean()


def main():
    t0 = time.time()
    curr = json.loads((R / 'training/omega-v4-curriculum.json').read_text())
    sp_log = json.loads((R / 'training/omega-v4-selfplay-log.json').read_text())
    v4_payload = json.loads((R / 'coding-transformer-v2-weights.json').read_text())
    word_vocab = v4_payload['word_vocab']

    model = OmegaSingularityV7(dropout=0.05).to(DEVICE)
    upcycle_from_v4_to_12_experts(model, v4_payload)

    total_params = sum(p.numel() for p in model.parameters())
    active_params = total_params - 5 * (NUM_EXPERTS - TOP_K) * (D * FF_EXP + FF_EXP + FF_EXP * D + D)
    print(f'Upcycled OmegaSingularityV7: {total_params:,} parameters ({NUM_EXPERTS} Experts, Top-{TOP_K} Sparse MoE, Active={active_params:,}, {SEM_DIM}D Head)', flush=True)

    tok_to_cid = {}
    def get_cid(toks):
        k = tuple(toks)
        if k not in tok_to_cid:
            tok_to_cid[k] = len(tok_to_cid)
        return tok_to_cid[k]

    records = []
    for task in curr['supervised_tasks']:
        cid = get_cid(task['tokens'])
        dom = domain12_for_tokens(task['tokens'])
        for p in task['train']:
            records.append((p, task['tokens'], 1.0, 1.0, cid, dom))
    sup_end = len(records)

    for task in curr['compositional_tasks']:
        cid = get_cid(task['tokens'])
        dom = domain12_for_tokens(task['tokens'])
        for p in task['train']:
            records.append((p, task['tokens'], 1.0, 1.0, cid, dom))
    comp_end = len(records)

    discovered = sp_log.get('discovered_asts', {})
    for ch in curr['selfplay_challenges']:
        if ch['id'] in discovered:
            toks = discovered[ch['id']]
            cid = get_cid(toks)
            dom = domain12_for_tokens(toks)
            for p in v4.expand_selfplay_prompts(ch['prompts']):
                records.append((p, toks, 1.0, 1.0, cid, dom))
    sp_end = len(records)

    # Also add Grandmaster / Olympiad natural Korean prompt clusters for 12-Expert Router + 64D Semantic Head specialization!
    gm_prompt_clusters = [
        (['다익스트라 최단 거리 배열을 구해줘', '가중치 그래프 시작점에서 모든 정점까지 최단 경로 구해줘', 'dijkstra 최단 경로 알고리즘 짜줘'], 9),
        (['위상 정렬 순서를 구해줘', '방향 그래프 선후관계 위상정렬 코드 짜줘', 'topological sort 구현해줘'], 9),
        (['크루스칼 최소 신장 트리 가중치 합 구해줘', '유니온 파인드로 최소 스패닝 트리 비용 구해줘', 'kruskal mst 구현해줘'], 9),
        (['빗물 가두기 총 빗물 양을 구해줘', '기둥 높이 배열에서 고이는 빗물 용량 계산해줘', 'trapping rain water 해법 짜줘'], 2),
        (['히스토그램에서 가장 큰 직사각형 넓이 구해줘', '막대 그래프 최대 직사각형 면적 단조 스택으로 구해줘', 'largest rectangle in histogram 짜줘'], 3),
        (['슬라이딩 윈도우 최댓값 배열을 구해줘', '크기 k 윈도우 이동하며 각 구간 최댓값 구해줘', 'sliding window maximum 덱으로 짜줘'], 3),
        (['0/1 배낭 문제 최대 가치를 구해줘', '무게 제한 안에서 물건 가치 합 최댓값 배낭 DP 짜줘', '0-1 knapsack 동적계획법 구현해줘'], 7),
        (['KMP 문자열 패턴 매칭 모든 위치 인덱스 찾아줘', '긴 텍스트에서 패턴이 등장하는 시작 인덱스 배열 KMP로 구해줘'], 4),
        (['트라이 접두사 일치 단어 개수를 구해줘', '단어 사전에 각 접두사로 시작하는 단어 수 세어줘', 'prefix trie 검색 구현해줘'], 4),
        (['N-퀸 배치 가능한 경우의 수를 구해줘', 'n queens 체스판 퀸 공격 없이 놓는 방법 수 비트마스크로 구해줘'], 0),
        (['문자열 사칙연산 수식을 괄호 우선순위에 맞게 계산해줘', '중위 표기 수식 파서 계산기 코드 짜줘'], 4),
        (['LRU 캐시 동작 결과를 시뮬레이션해줘', '최근 최소 사용 캐시 get put 구현해줘'], 5),
    ]

    pack = v4.pack_examples([(r[0], r[1], r[2], r[3]) for r in records], word_vocab, include_negatives=True)
    N_total = pack['g'].shape[0]
    cluster_arr = np.arange(N_total, dtype=np.int64)
    domain_arr = np.zeros(N_total, dtype=np.int64)
    for i, r in enumerate(records):
        cluster_arr[i] = r[4]
        domain_arr[i] = r[5]
    for i in range(sp_end, N_total):
        cluster_arr[i] = 100000 + i
        domain_arr[i] = i % NUM_EXPERTS
    cluster_t = torch.from_numpy(cluster_arr)
    domain_t = torch.from_numpy(domain_arr)

    val_tuples = [(p, t['tokens'], 1.0, 1.0) for t in (curr['supervised_tasks'] + curr['compositional_tasks']) for p in t['validation']]
    val_pack = v4.pack_examples(val_tuples, word_vocab, include_negatives=False)

    # Phase 1: Train 12-Expert Routers + Expert Expansion Channels while keeping backbone rock-steady
    steps = 220
    router_params, moe_params, slow_params = [], [], []
    for name, p in model.named_parameters():
        if name.startswith('sem_') or '.moe.router.' in name:
            router_params.append(p)
        elif '.moe.fc' in name:
            moe_params.append(p)
        else:
            slow_params.append(p)

    opt = torch.optim.AdamW([
        {'params': slow_params, 'lr': 1.2e-5, 'weight_decay': 0.005},
        {'params': moe_params, 'lr': 9.0e-5, 'weight_decay': 0.01},
        {'params': router_params, 'lr': 2.5e-3, 'weight_decay': 0.01}
    ])
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=steps, eta_min=1.5e-5)
    rng = np.random.default_rng(SEED)

    by_cluster = {}
    for i in range(sp_end):
        by_cluster.setdefault(int(cluster_arr[i]), []).append(i)
    multi_clusters = [c for c, idxs in by_cluster.items() if len(idxs) >= 2]

    if '--polish-only' in sys.argv and (R / 'coding-mutant-weights.json').exists():
        prev_payload = json.loads((R / 'coding-mutant-weights.json').read_text())
        sd = model.state_dict()
        for k, entry in prev_payload['weights'].items():
            if k.startswith('sem_'):
                continue
            if 'data' in entry:
                sd[k].copy_(torch.tensor(entry['data'], dtype=torch.float32).view(*entry['shape']))
            else:
                rows, cols = entry['shape']
                q = np.frombuffer(base64.b64decode(entry['q']), dtype=np.int8).reshape(rows, cols)
                sc = np.array(entry['s'], dtype=np.float32)[:, None]
                sd[k].copy_(torch.from_numpy((q.astype(np.float32) * sc)))
        steps = 0

    model.train()
    for step in range(1, steps + 1):
        chosen_c = rng.choice(multi_clusters, size=14, replace=False)
        pair_idxs = []
        for c in chosen_c:
            pair_idxs.extend(rng.choice(by_cluster[int(c)], size=2, replace=False).tolist())
        extra = (
            rng.integers(0, sup_end, size=14).tolist() +
            rng.integers(sup_end, comp_end, size=5).tolist() +
            rng.integers(comp_end, sp_end, size=5).tolist() +
            rng.integers(sp_end, N_total, size=4).tolist()
        )
        batch_idx = torch.tensor(pair_idxs + extra, dtype=torch.long)

        g = pack['g'][batch_idx].to(DEVICE)
        w = pack['w'][batch_idx].to(DEVICE)
        sid = pack['sid'][batch_idx].to(DEVICE)
        smsk = pack['smsk'][batch_idx].to(DEVICE)
        pad = pack['pad'][batch_idx].to(DEVICE)
        dec_in = pack['dec_in'][batch_idx].to(DEVICE)
        dec_tgt = pack['dec_tgt'][batch_idx].to(DEVICE)
        eos_pos = pack['eos_pos'][batch_idx].to(DEVICE)
        val_lbl = pack['val_label'][batch_idx].to(DEVICE)
        c_ids = cluster_t[batch_idx].to(DEVICE)
        d_ids = domain_t[batch_idx].to(DEVICE)

        active_s = max(2, int((~pad).sum(dim=1).max().item()))
        active_t = max(2, int(eos_pos.max().item()) + 1)

        enc_out, sem_vec, enc_routes = model.encode_with_routes(
            g, w[:, :active_s - 1], sid[:, :active_s - 1], smsk[:, :active_s - 1], pad[:, :active_s]
        )
        logits, val_logits, dec_routes = model.decode_with_routes(dec_in[:, :active_t], enc_out, pad[:, :active_s])

        ce = F.cross_entropy(logits.reshape(-1, v4.VOCAB_OUT), dec_tgt[:, :active_t].reshape(-1), ignore_index=-100, label_smoothing=0.015)
        term_val = val_logits[torch.arange(batch_idx.shape[0], device=DEVICE), eos_pos]
        v_loss = F.binary_cross_entropy_with_logits(term_val, val_lbl)
        con_loss = supervised_contrastive_loss(sem_vec[:28], c_ids[:28])

        pos_mask = val_lbl > 0.5
        dom_loss = torch.tensor(0.0, device=DEVICE)
        lb_loss = torch.tensor(0.0, device=DEVICE)
        all_routes = enc_routes + dec_routes
        for r_log in all_routes:
            mean_r = r_log.mean(dim=1)
            if pos_mask.any():
                dom_loss = dom_loss + F.cross_entropy(mean_r[pos_mask], d_ids[pos_mask], label_smoothing=0.20)
            probs = torch.softmax(r_log, dim=-1).reshape(-1, NUM_EXPERTS)
            frac = probs.mean(dim=0)
            lb_loss = lb_loss + NUM_EXPERTS * (frac * frac).sum()
        dom_loss = dom_loss / len(all_routes)
        lb_loss = lb_loss / len(all_routes)

        loss = ce + 0.22 * v_loss + 0.20 * con_loss + 0.09 * dom_loss + 0.02 * lb_loss
        opt.zero_grad()
        loss.backward()
        torch.nn.utils.clip_grad_norm_(model.parameters(), 1.0)
        opt.step()
        sched.step()
        if step % 110 == 0 or step == steps:
            print(f'Step {step}/{steps} | ce={ce.item():.4f} | dom12={dom_loss.item():.4f} | lb={lb_loss.item():.3f}', flush=True)

    # Phase 2: Dedicated 600-step 64D Contrastive Semantic Vector Polish (including Olympiad/Grandmaster clusters!)
    sem_prompts, sem_cids = [], []
    for task in curr['supervised_tasks'] + curr['compositional_tasks']:
        cid = get_cid(task['tokens'])
        for ep in v4.expand_selfplay_prompts(task['train'][:6])[:16]:
            sem_prompts.append(ep); sem_cids.append(cid)
    for ch in curr['selfplay_challenges']:
        if ch['id'] in discovered:
            cid = get_cid(discovered[ch['id']])
            for ep in v4.expand_selfplay_prompts(ch['prompts'])[:16]:
                sem_prompts.append(ep); sem_cids.append(cid)
    for idx_gm, (gm_ps, _) in enumerate(gm_prompt_clusters):
        cid = 5000 + idx_gm
        for ep in v4.expand_selfplay_prompts(gm_ps)[:16]:
            sem_prompts.append(ep); sem_cids.append(cid)

    sg_all, sw_all, ssid_all, ssmsk_all, spad_all = v4.encode_prompt_tensors(sem_prompts, word_vocab)
    sem_cid_t = torch.tensor(sem_cids, dtype=torch.long)
    sem_by_c = {}
    for idx_s, cv in enumerate(sem_cids):
        sem_by_c.setdefault(cv, []).append(idx_s)
    sem_multi = [c for c, idxs in sem_by_c.items() if len(idxs) >= 2]

    model.eval()
    with torch.no_grad():
        chunks = []
        for s_i in range(0, len(sem_prompts), 128):
            e_i = min(len(sem_prompts), s_i + 128)
            bg, bw, bsid, bsmsk, bpad = (
                sg_all[s_i:e_i].to(DEVICE), sw_all[s_i:e_i].to(DEVICE),
                ssid_all[s_i:e_i].to(DEVICE), ssmsk_all[s_i:e_i].to(DEVICE), spad_all[s_i:e_i].to(DEVICE)
            )
            benc, _, _ = model.encode_with_routes(bg, bw, bsid, bsmsk, bpad)
            vf = (~bpad).float().unsqueeze(-1)
            bpool = (benc * vf).sum(dim=1) / vf.sum(dim=1).clamp(min=1.0)
            chunks.append(torch.cat([bg, benc[:, 0, :], bpool], dim=-1))
        cached_sem_in = torch.cat(chunks, dim=0)

    sem_opt = torch.optim.AdamW(list(model.sem_fc1.parameters()) + list(model.sem_fc2.parameters()), lr=2.0e-3, weight_decay=0.10)
    sem_drop = nn.Dropout(0.30)
    sem_drop.train()
    for _ in range(600):
        chosen_c = rng.choice(sem_multi, size=min(48, len(sem_multi)), replace=False)
        p_idxs = []
        for c in chosen_c:
            p_idxs.extend(rng.choice(sem_by_c[int(c)], size=2, replace=False).tolist())
        p_t = torch.tensor(p_idxs, dtype=torch.long, device=DEVICE)
        x_in = sem_drop(cached_sem_in[p_t])
        s_vec = F.normalize(model.sem_fc2(gelu_tanh(model.sem_fc1(x_in))), p=2, dim=-1, eps=1e-6)
        s_loss = supervised_contrastive_loss(s_vec, sem_cid_t[p_idxs].to(DEVICE), temp=0.14)
        sem_opt.zero_grad()
        s_loss.backward()
        sem_opt.step()

    weights_json, param_count = v4.quantize_and_sync_model(model)
    model.eval()

    with torch.no_grad():
        vg, vw, vsid, vsmsk, vpad = (
            val_pack['g'].to(DEVICE), val_pack['w'].to(DEVICE), val_pack['sid'].to(DEVICE),
            val_pack['smsk'].to(DEVICE), val_pack['pad'].to(DEVICE)
        )
        venc, _, _ = model.encode_with_routes(vg, vw, vsid, vsmsk, vpad)
        vlog, _, _ = model.decode_with_routes(val_pack['dec_in'].to(DEVICE), venc, vpad)
        val_loss = float(F.cross_entropy(vlog.reshape(-1, v4.VOCAB_OUT), val_pack['dec_tgt'].to(DEVICE).reshape(-1), ignore_index=-100).item())

        p_test = [
            '배열에서 홀수 원소만 골라 제곱한 뒤 합계를 구해줘',
            '정수 목록의 홀수들을 제곱해서 전부 더한 값을 반환해줘',
            '가중치 그래프 시작점에서 모든 정점까지 다익스트라 최단 경로 구해줘',
            '주어진 두 양의 정수의 최대공약수를 유클리드 호제법으로 구해줘'
        ]
        tg, tw, tsid, tsmsk, tpad = v4.encode_prompt_tensors(p_test, word_vocab)
        _, tsem, _ = model.encode_with_routes(tg.to(DEVICE), tw.to(DEVICE), tsid.to(DEVICE), tsmsk.to(DEVICE), tpad.to(DEVICE))
        same_cos = float((tsem[0] * tsem[1]).sum().item())
        diff_cos = float((tsem[0] * tsem[2]).sum().item())
        print(f'Post-Quantization Val Loss: {val_loss:.4f} | 64D Paraphrase Cos={same_cos:.4f} vs Unrelated Cos={diff_cos:.4f}', flush=True)

        parity_cases = []
        for pr in p_test:
            pg, pw, psid, psmsk, ppad = v4.encode_prompt_tensors([pr], word_vocab)
            penc, psem, penc_r = model.encode_with_routes(pg.to(DEVICE), pw.to(DEVICE), psid.to(DEVICE), psmsk.to(DEVICE), ppad.to(DEVICE))
            din0 = torch.tensor([[v4.BOS_ID]], dtype=torch.long, device=DEVICE)
            plog, _, _ = model.decode_with_routes(din0, penc, ppad.to(DEVICE))
            top_sig = int(plog[0, 0, :v4.SIG_COUNT].argmax().item())
            parity_cases.append({
                'prompt': pr,
                'sem_vec_head8': [round(float(x), 5) for x in psem[0, :8].cpu().tolist()],
                'top_sig_id': top_sig,
                'top_sig_logit': round(float(plog[0, 0, top_sig].item()), 5),
                'enc0_cls_top2': torch.topk(penc_r[0][0, 0], TOP_K).indices.cpu().tolist()
            })

    payload = {
        'schema': 7,
        'format': 'jarvis-omega-singularity-moe-v7-int8',
        'tokens': v4.TOKEN_NAMES,
        'word_vocab': word_vocab,
        'experts': EXPERT_NAMES,
        'metadata': {
            'version': '7.0.0',
            'seed': SEED,
            'parameters': param_count,
            'active_parameters_per_token': active_params,
            'num_experts': NUM_EXPERTS,
            'top_k_experts': TOP_K,
            'ff_expert': FF_EXP,
            'semantic_hid': SEM_HID,
            'semantic_dim': SEM_DIM,
            'enc_layers': ENC_L,
            'layers': DEC_L,
            'dimension': D,
            'heads': NH,
            'src_ctx': v4.SRC_CTX,
            'ctx': v4.CTX,
            'val_loss': round(val_loss, 5),
            'paraphrase_cosine': round(same_cos, 4),
            'unrelated_cosine': round(diff_cos, 4),
            'training_seconds': round(time.time() - t0, 2),
            'parity_probes': parity_cases
        },
        'weights': weights_json
    }

    out_path = R / 'coding-mutant-weights.json'
    out_path.write_text(json.dumps(payload, ensure_ascii=False, separators=(',', ':')))
    kb = out_path.stat().st_size / 1024.0
    print(f'SAVED {out_path.name}: {kb:.1f} KB ({param_count:,} params, {active_params:,} active/tok) in {time.time() - t0:.1f}s', flush=True)


if __name__ == '__main__':
    main()
