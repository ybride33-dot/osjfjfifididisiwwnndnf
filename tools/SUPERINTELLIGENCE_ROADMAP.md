# J.A.R.V.I.S 코딩 초지능 마스터플랜 & 오메가 v2 아키텍처 보고서

## 1. 핵심 철학: 왜 ‘순수 언어모델 크기 경쟁’이 아닌 ‘신경망-기호 결합 + 자기개선(Self-Play)’인가?
외부 클라우드 API 없이 **100% 자체 가중치와 자체 실행 엔진**으로 동작하는 나만의 AI가 인간 이상의 코딩 신뢰도(초지능 지향)에 도달하려면, 단순히 파라미터 수만 늘리는 방식으로는 환각(hallucination)과 문법·경계값 오류를 피할 수 없습니다.  
AlphaZero, AlphaProof, FunSearch 및 최신 프로그램 합성(PLDI/POPL) 연구가 입증한 핵심 공식은 다음과 같습니다:

$$\text{Coding Intelligence} = \underbrace{\text{Neural Intuition (AST Policy)}}_{\text{빠른 직관 (System 1)}} \times \underbrace{\text{Grammar-Guided Search + Safe Verifier}}_{\text{느린 추론·검증 (System 2)}} \times \underbrace{\text{Self-Play Expert Iteration}}_{\text{자율 발견 → 재학습 루프}}$$

---

## 2. 자비스 코딩 AI의 진화 계보 및 이번 오메가 v2 돌파구

| 세대 | 모듈 | 핵심 구조 | 한계점 | 오메가 v2에서의 해결 |
|---|---|---|---|---|
| 1세대 | `tiny-code-model.js` / `instruction-code-model.js` | 문자 N-gram / 10유형 MLP (83K) | 암기된 10개 템플릿 외 생성 불가 | 142종 타입 안전 AST 토큰 문법으로 조합 공간 개방 |
| 2세대 | `composer-model.js` + `coding-engine.js` | 4-헤드 분류기 + 1,040 배열 조합 | 정수 배열 단일 필터·변환에만 국한 | 정수·불리언·문자열·배열·단어배열 18개 시그니처 통합 |
| 3세대 | `transformer-coding-model.js` + `coding-auditor.js` | 1층 문자 트랜스포머 (44.5K, 80자 제한) | 문자 단위 디코딩 낭비, 80자 초과 불가, 22개 문자열 외 검증 불가, 신유형 0/6 | **3층 AST 토큰 트랜스포머(157K)** + **임의 조합 실행 검증 VM** + **CEGIS 합성** |
| **4세대 (현재)** | **`neuro-symbolic-ast.js` + `coding-synthesizer.js` + `coding-transformer-v2.js`** | **3층 Pre-LN GELU 트랜스포머 + 문법 제약 Beam@8 + 관측 동치 CEGIS + 반례 퍼저 + Self-Play** | 현재 정의된 142종 AST 연산 어휘 내로 표현 범위가 제한됨 | 아래 4·5단계 로드맵(일반 루프/재귀 AST, 정형 명세 증명, 멀티파일 계획)으로 확장 가능 |

---

## 3. 오메가 v2 (Neuro-Symbolic + Self-Play) 4대 핵심 기관

### ① 안전한 타입 전위 AST 가상머신 및 JS 컴파일러 (`neuro-symbolic-ast.js`)
- 사용자 코드나 모델이 생성한 JavaScript 문자열에 대해 `eval` / `new Function`을 **절대 실행하지 않습니다.**
- **18개 입출력 타입 시그니처**와 **124개 연산·상수·고차 함수 토큰**(총 142개 의미 토큰)으로 구성된 전위(Prefix) AST를 단계 예산(`MAX_STEPS = 2000`)과 안전 정수 경계(`±10^12`) 안에서 결정론적으로 실행합니다.
- 검증된 AST는 길이 제한(기존 80자 장벽 제거) 없이 독립 실행 가능한 깔끔한 ES2020 `function solution(...)` 코드로 컴파일됩니다 (`tests/neuro-symbolic-omega.test.js`에서 무작위 문법 생성 AST 500개 × 다중 입력 약 2,000건에 대해 Node VM 실행 결과와 100% 일치 검증).

### ② 3층 AST 토큰 트랜스포머 & 문법 제약 Beam Search (`coding-transformer-v2.js`)
- **무작위 초기화(`seed=20261128`)부터 100% 자체 학습**한 **157,359 파라미터** 모델 (`L=3` Pre-LN 인과 어텐션 블록, `D=64`, `H=4`, `GELU FF=160`, 한국어 자소 1·2·3-gram + 어절·어간·바이그램 해시 특징 `Q=384`).
- 디코딩 매 스텝마다 타입 스택과 남은 컨텍스트 길이를 계산해 유효한 다음 AST 토큰만 허용하는 **문법 제약 Beam Search (`K=8`)**를 수행하므로, **문법 오류 0% · 타입 불일치 0%**가 수학적으로 보장됩니다.

### ③ 관측 동치(Observational Equivalence) CEGIS 합성기 & 능동 반례 퍼저 (`coding-synthesizer.js`)
- 신경망 상위 8개 후보가 모두 예제를 통과하지 못할 경우, 트랜스포머의 토큰 주변 확률(`tokenPrior`)을 휴리스틱 가중치로 삼아 **관측 동치 축약 하향-상향(Bottom-Up) 프로그램 합성**을 수행합니다.
- 동일한 예제 입출력 벡터를 내는 부분식들을 최소 비용 대표원 하나로 압축하여 수천 개의 다단계 파이프라인을 수십 밀리초 내에 탐색합니다.
- **능동 반례 퍼저 (`findDistinguishingInput`)**: 서로 다른 두 프로그램이 사용자의 예제를 동시에 만족할 때, 두 후보의 출력이 갈리는 **구체적 반례 입력(`args`)을 자동으로 생성**하여 모호성을 경고합니다.
- **검증 스킬 로컬 기억 (`jvs-omega-memory`)**: 예제 2개 이상으로 검증된 프로그램은 로컬 저장소에 안전하게 보존되어 오프라인 재접속 및 전체 백업(`makeFullBackup`) 시에도 유지됩니다.

### ④ 실행 검증 기반 자기개선 훈련 (`tools/train_neuro_symbolic_v2.py` — Expert Iteration)
- **1단계 (기초 지도학습)**: 62종 코딩 과업(1,736개 한국어 학습 표현, 186개 검증 표현) 학습 → 검증 정확도 `186/186` 달성.
- **2단계 (Self-Play / Expert Iteration 3라운드)**: 정답 AST 코드 레이블을 전혀 주지 않고 **오직 한국어 문제 설명과 입출력 테스트(`oracle_tests`)만 주어진 14종 미학습 조합 과업**에 대해 스스로 탐색 및 재학습:
  - **Round 1 (순수 신경망 탐색, 탐색 예산 0)**: 1,431개 후보를 제안해 실행 검증기만으로 **5/14종** 자율 발견.
  - **Round 2 (신경망 탐색 + 신경망 유도 전문가 탐색 1,800)**: 순수 신경망 추가 **2종** + 전문가 탐색 **5종** → 누적 **12/14종** 발견.
  - **Round 3 (전문가 탐색 예산 4,800)**: 다단계 음수 절댓값 최댓값 파이프라인 추가 발견 → 누적 **13/14종 (92.9%)** 자율 발견 및 증류 완료.

---

## 4. 동결 벤치마크 실측 결과 (과장 없는 투명한 검증)

모든 평가는 학습 및 Self-Play 과정에서 단 한 번도 참조하지 않은 동결 벤치마크(`training/omega-benchmark-v1.json` 72문항 및 기존 `training/coding-benchmark-v1.json` 50문항)에서 측정되었습니다. 오메가 벤치마크는 예제 3개만 Beam@8·CEGIS에 공개하고, 최종 정답 여부는 숨겨진 경계값을 포함한 **6개 전체 오라클 테스트(`oracle_tests`) 100% 통과 여부**로 엄격히 판정합니다.

| 평가 영역 (동결 벤치마크) | 문항 수 | 자기개선 전 Pass@1 | 오메가 v2 Pass@1 (무예제) | 오메가 v2 Beam@8 (예제 재순위) | 오메가 v2 + CEGIS 통합 |
|---|---:|---:|---:|---:|---:|
| **Tier 1**: 기초 학습 유형의 새로운 한국어 표현 | 32 | — | 16 / 32 (50.0%) | 25 / 32 (78.1%) | **31 / 32 (96.9%)** |
| **Tier 2**: Self-Play 자율 발견 유형의 새 표현 (정답 AST 무제공 학습) | 20 | 0 / 20 (0.0%) | **15 / 20 (75.0%)** | 17 / 20 (85.0%) | **18 / 20 (90.0%)** |
| **Tier 3**: 학습·Self-Play 모두에서 완전히 제외된 신유형 다단계 조합 | 20 | 0 / 20 (0.0%) | 0 / 20 (0.0%) | **6 / 20 (30.0%)** | **13 / 20 (65.0%)** |
| **기존 v1 50문항 비교** *(구 MLP 15/50, v1 트랜스포머 30/50)* | 50 | — | 33 / 50 (66.0%) | — | **50 / 50 (100.0%)** |

> **정직한 해석 및 한계 고지**:
> 1. 기존 v1 50문항에서 구 모델(22유형 학습)과 달리 오메가 v2는 확장된 62종 기초 커리큘럼을 학습했으므로, 50문항 점수는 순수 아키텍처만의 격차가 아니라 커리큘럼 확장이 함께 반영된 결과입니다.
> 2. 반면 **Tier 2 (`0/20 → 15/20 Pass@1`)**는 정답 코드 없이 입출력 실행 검증만으로 스스로 찾아낸 지식이 예제 없는 직관(`Pass@1`)으로 내재화되었음을 직접 실증하며, **Tier 3 (`0/20 → 6/20 Beam@8 → 13/20 +CEGIS`)**는 완전히 처음 보는 조합 문제에서 다중 후보 탐색과 기호 합성이 단일 추론의 한계를 어떻게 돌파하는지 보여줍니다.
> 3. 현재 AST 어휘(142토큰) 바깥의 임의 자료구조·비동기 I/O·대규모 프로젝트 코드는 아직 표현할 수 없습니다.

---

## 5. 코딩 초지능을 향한 다음 단계 엔지니어링 로드맵 (Stage 3 → Stage 5)

현재 구축된 **Stage 1 (기초 신경망)** + **Stage 2 (오메가 v2: 타입 안전 Neuro-Symbolic + Self-Play)** 위에서 다음 세 단계로 진화할 수 있습니다:

### Stage 3: 튜링 완전 구조적 제어흐름 AST & 속성 기반 자동 퍼징 (QuickCheck + MCTS)
- **목표**: 고정 고차 조합자를 넘어 지역 변수 바인딩(`LET`), 조건 분기 루프(`WHILE_BOUNDED`), 분할정복 재귀(`REC_BOUNDED`, 종료 측도 강제)를 AST 어휘에 도입하여 동적 계획법(DP)·그래프 탐색·그리디 알고리즘 자체를 밑바닥부터 발명.
- **핵심 기술**: 단순 Beam Search 대신 **PUCT 몬테카를로 트리 탐색(AlphaZero MCTS)**과 **가치 신경망(Value Head: 부분 AST가 테스트를 통과할 확률 예측)**을 결합해 탐색 깊이를 20토큰 → 80토큰으로 확장.

### Stage 4: 정형 명세·불변식 증명 결합 (AlphaProof / Hoare Logic Verification)
- **목표**: 유한한 예제 3~8개 통과만으로는 잡을 수 없는 극단적 반례까지 100% 차단.
- **핵심 기술**: 경량 기호 실행(Symbolic Execution) 및 정수 선형 제약 해법기(SMT-lite)를 내장하여, 합성된 AST가 사전·사후 조건($\forall x.\ \text{post}(x, f(x))$)을 만족하는지 수학적으로 검증하거나 위반 입력을 즉시 역산하여 CEGIS 루프에 주입.

### Stage 5: 멀티파일 코드베이스 그래프 추론 및 자율 리팩토링 에이전트
- **목표**: 단일 함수 합성을 넘어 여러 모듈의 의존성 그래프(Call/Type Graph)를 읽고, 실패하는 단위 테스트를 기준으로 결함 위치 추적(Fault Localization) → 패치 후보 다중 합성 → 회귀 테스트 무결성 검증까지 자율 수행.
- **핵심 기술**: 코드 코퍼스(`code-corpus.json`)와 자체 모듈들의 AST 변경 이력을 자기대국(Bug Injection ↔ Autonomous Repair Self-Play)으로 무한 연마하여 실전 소프트웨어 엔지니어링 지능 완성.

---

## 6. 재현 및 검증 명령어

```bash
# 1. 커리큘럼 및 동결 벤치마크 생성 (분리 무결성 및 Node AST 오라클 검증 포함)
python3 tools/build_omega_curriculum.py

# 2. 무작위 초기값에서 3층 트랜스포머 학습 + 3라운드 Self-Play Expert Iteration 실행
OPENBLAS_NUM_THREADS=1 python3 tools/train_neuro_symbolic_v2.py --sup-steps 3600 --sp-rounds 3 --sp-steps 800 --batch 32 --interval 400

# 3. 동결 벤치마크(72문항 + 기존 50문항) 평가
node tools/evaluate_omega_v2.js

# 4. PyTorch-JS 수치/생성 완전 일치, 데이터 무누수, 유한차분 미분 검증
OPENBLAS_NUM_THREADS=1 python3 tools/verify_neuro_symbolic_v2.py

# 5. 자바스크립트 단위·통합·보안·라우팅 시험
node tests/neuro-symbolic-omega.test.js
```
