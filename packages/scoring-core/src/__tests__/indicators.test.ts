import { describe, it, expect } from 'vitest';
import {
  mean,
  std,
  zscore,
  sigmoid,
  percentileRank,
  normalizeFeature,
  smaAt,
  returnAt,
  bollingerWidthAt,
  rsVsBtcAt,
  atrPctAt,
  computeRegimeFactor,
  volSurgeAt,
  volAccelAt,
  breakoutDistAt,
  bbSqueezeAt,
  oiAccelAt,
  sectorRsAt,
  computeSectorMeans,
  ma200ReclaimAt,
  mcVsAthAt,
} from '../indicators.js';

// ─── mean ────────────────────────────────────────────────────────────────────
describe('mean', () => {
  it('tính đúng trung bình', () => expect(mean([1, 2, 3])).toBe(2));
  it('single element', () => expect(mean([5])).toBe(5));
  it('mảng rỗng → NaN', () => expect(mean([])).toBeNaN());
  it('số âm', () => expect(mean([-1, 1])).toBe(0));
});

// ─── std ─────────────────────────────────────────────────────────────────────
describe('std', () => {
  it('tính đúng sample std', () => {
    const s = std([2, 4, 4, 4, 5, 5, 7, 9]);
    expect(s).toBeCloseTo(2.138, 2);
  });
  it('tất cả bằng nhau → 0', () => expect(std([3, 3, 3])).toBe(0));
  it('single → NaN', () => expect(std([1])).toBeNaN());
  it('rỗng → NaN', () => expect(std([])).toBeNaN());
});

// ─── zscore ──────────────────────────────────────────────────────────────────
describe('zscore', () => {
  it('happy path — giá trị 2 std trên mean', () => {
    const history = Array.from({ length: 20 }, (_, i) => i); // 0..19, mean=9.5, std≈5.92
    const z = zscore(19, history);
    expect(z).toBeGreaterThan(1);
  });
  it('std = 0 → trả 0', () => expect(zscore(5, [5, 5, 5, 5, 5])).toBe(0));
  it('lịch sử < 5 → trả 0 (cold-start)', () => expect(zscore(10, [5, 6])).toBe(0));
  it('lịch sử rỗng → trả 0', () => expect(zscore(10, [])).toBe(0));
  it('giá trị bằng mean → ~0', () => {
    const history = [10, 10, 10, 10, 10, 10];
    expect(zscore(10, history)).toBe(0);
  });
});

// ─── sigmoid ─────────────────────────────────────────────────────────────────
describe('sigmoid', () => {
  it('sigmoid(0) = 0.5', () => expect(sigmoid(0)).toBeCloseTo(0.5));
  it('sigmoid(+lớn) gần 1', () => expect(sigmoid(10)).toBeCloseTo(1, 3));
  it('sigmoid(-lớn) gần 0', () => expect(sigmoid(-10)).toBeCloseTo(0, 3));
  it('sigmoid(1) ≈ 0.731', () => expect(sigmoid(1)).toBeCloseTo(0.731, 2));
});

// ─── percentileRank ──────────────────────────────────────────────────────────
describe('percentileRank', () => {
  it('giá trị lớn nhất → 1.0', () => expect(percentileRank(10, [1, 2, 5, 10])).toBe(1));
  it('giá trị nhỏ nhất → tỉ lệ đúng', () => expect(percentileRank(1, [1, 2, 5, 10])).toBe(0.25));
  it('dân số rỗng → 0.5 (neutral)', () => expect(percentileRank(5, [])).toBe(0.5));
  it('tất cả bằng nhau, value bằng → 1.0', () => expect(percentileRank(5, [5, 5, 5])).toBe(1));
  it('value thấp hơn tất cả → 0', () => expect(percentileRank(0, [1, 2, 3])).toBe(0));
});

// ─── normalizeFeature ────────────────────────────────────────────────────────
describe('normalizeFeature', () => {
  it('kết quả trong [0, 1]', () => {
    const history = Array.from({ length: 30 }, (_, i) => i);
    const population = Array.from({ length: 100 }, (_, i) => i);
    const v = normalizeFeature(50, history, population);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  });
  it('feature = median history + median population → gần 0.5', () => {
    const arr = Array.from({ length: 20 }, (_, i) => i + 1); // 1..20
    const v = normalizeFeature(10, arr, arr);
    expect(v).toBeCloseTo(0.5, 0);
  });
  it('feature rất cao → cross-sectional cao, tổng > 0.7', () => {
    // history std=0 → zscore=0 → sigmoid=0.5; value>>population → cs=1.0
    // result = 0.5 * 0.5 + 0.5 * 1.0 = 0.75
    const hist = Array.from({ length: 20 }, () => 1);
    const pop = Array.from({ length: 50 }, () => 1);
    const v = normalizeFeature(1000, hist, pop);
    expect(v).toBeGreaterThan(0.7);
  });
});

// ─── smaAt ───────────────────────────────────────────────────────────────────
describe('smaAt', () => {
  const s = [1, 2, 3, 4, 5];
  it('SMA3 tại i=2 → mean(1,2,3) = 2', () => expect(smaAt(s, 2, 3)).toBe(2));
  it('SMA3 tại i=4 → mean(3,4,5) = 4', () => expect(smaAt(s, 4, 3)).toBe(4));
  it('chưa đủ data → NaN', () => expect(smaAt(s, 1, 3)).toBeNaN());
  it('i ngoài phạm vi → NaN', () => expect(smaAt(s, 10, 3)).toBeNaN());
});

// ─── returnAt ────────────────────────────────────────────────────────────────
describe('returnAt', () => {
  const s = [100, 110, 121];
  it('return 2 ngày từ i=2 → (121/100)-1 = 0.21', () => {
    expect(returnAt(s, 2, 2)).toBeCloseTo(0.21);
  });
  it('không đủ data → NaN', () => expect(returnAt(s, 0, 2)).toBeNaN());
  it('mẫu số (prev) = 0 → NaN', () => expect(returnAt([0, 100, 200], 2, 2)).toBeNaN());
  it('tử số (cur) = 0 với prev > 0 → return -1 (KHÔNG loại nhầm)', () => {
    expect(returnAt([100, 50, 0], 2, 1)).toBeCloseTo(-1);
  });
  it('giá trị âm hữu hạn vẫn tính (không bị falsy loại)', () => {
    // prev=-5 (hữu hạn, ≠0), cur=-10 → (-10/-5)-1 = 1
    expect(returnAt([1, -5, -10], 2, 1)).toBeCloseTo(1);
  });
});

// ─── bollingerWidthAt ────────────────────────────────────────────────────────
describe('bollingerWidthAt', () => {
  it('dãy phẳng → width ~0', () => {
    const flat = Array.from({ length: 25 }, () => 100);
    expect(bollingerWidthAt(flat, 24, 20)).toBeCloseTo(0, 4);
  });
  it('chưa đủ data → NaN', () => {
    const s = Array.from({ length: 10 }, () => 100);
    expect(bollingerWidthAt(s, 9, 20)).toBeNaN();
  });
  it('width ≥ 0', () => {
    const s = Array.from({ length: 25 }, (_, i) => 100 + Math.sin(i) * 10);
    expect(bollingerWidthAt(s, 24, 20)).toBeGreaterThanOrEqual(0);
  });
});

// ─── rsVsBtcAt ───────────────────────────────────────────────────────────────
describe('rsVsBtcAt', () => {
  const coin = [100, 110, 121, 133, 146, 161, 177, 195]; // +95% qua 7 ngày
  const btc = [100, 101, 102, 103, 104, 105, 106, 107]; // +7%
  it('coin outperform → RS dương', () => {
    const rs = rsVsBtcAt(coin, btc, 7, 7);
    expect(rs).toBeGreaterThan(0);
  });
  it('không đủ data → NaN', () => {
    expect(rsVsBtcAt([100, 110], [100, 105], 1, 7)).toBeNaN();
  });
});

// ─── computeRegimeFactor ─────────────────────────────────────────────────────
describe('computeRegimeFactor', () => {
  it('BTC trên SMA50 → 1.0', () => {
    const btc = Array.from({ length: 51 }, (_, i) => 100 + i); // tăng đều, close > SMA
    expect(computeRegimeFactor(btc, 50)).toBe(1.0);
  });
  it('BTC dưới SMA50 → 0.3', () => {
    const btc = Array.from({ length: 51 }, (_, i) => 200 - i); // giảm đều, close < SMA
    expect(computeRegimeFactor(btc, 50)).toBe(0.3);
  });
  it('không đủ 50 bar → neutral 1.0', () => {
    const btc = [100, 110, 120];
    expect(computeRegimeFactor(btc, 2)).toBe(1.0);
  });
});

// ─── volSurgeAt ──────────────────────────────────────────────────────────────
describe('volSurgeAt', () => {
  it('volume hôm nay = trung bình → 1.0', () => {
    const vols = Array.from({ length: 31 }, () => 100);
    expect(volSurgeAt(vols, 30)).toBeCloseTo(1.0);
  });
  it('volume x2 → surge > 1.5 (SMA30 include today nên hơi dưới 2)', () => {
    // SMA30 gồm cả ngày hôm nay (29×100 + 200)/30 ≈ 103.3 → surge ≈ 1.94
    const vols = Array.from({ length: 31 }, () => 100);
    vols[30] = 200;
    const surge = volSurgeAt(vols, 30);
    expect(surge).toBeGreaterThan(1.5);
    expect(surge).toBeLessThan(2.1);
  });
  it('chưa đủ 30 bar → NaN', () => {
    expect(volSurgeAt([100, 200], 1)).toBeNaN();
  });
});

// ─── volAccelAt ──────────────────────────────────────────────────────────────
describe('volAccelAt', () => {
  it('volume ổn định → accel ~1.0', () => {
    const vols = Array.from({ length: 23 }, () => 100);
    expect(volAccelAt(vols, 22)).toBeCloseTo(1.0);
  });
  it('chưa đủ 22 bar → NaN', () => {
    expect(volAccelAt([100, 200], 1)).toBeNaN();
  });
});

// ─── breakoutDistAt (S-4) ────────────────────────────────────────────────────
describe('breakoutDistAt', () => {
  // highs[0..54] cao nhất = 100; close[55] so với đỉnh cũ (KHÔNG gồm high[55]).
  const mk = (closeAt55: number, high55: number) => {
    const highs = Array.from({ length: 56 }, (_, i) => (i < 55 ? 100 : high55));
    const closes = Array.from({ length: 56 }, () => 90);
    closes[55] = closeAt55;
    return { highs, closes };
  };

  it('close vượt đỉnh cũ → dương (breakout)', () => {
    const { highs, closes } = mk(110, 999); // high[55]=999 bị bỏ qua
    expect(breakoutDistAt(closes, highs, 55)).toBeCloseTo(0.1, 5); // 110/100 - 1
  });
  it('close chạm đỉnh cũ → 0', () => {
    const { highs, closes } = mk(100, 50);
    expect(breakoutDistAt(closes, highs, 55)).toBeCloseTo(0, 5);
  });
  it('close dưới đỉnh cũ → âm', () => {
    const { highs, closes } = mk(80, 50);
    expect(breakoutDistAt(closes, highs, 55)).toBeCloseTo(-0.2, 5);
  });
  it('no-look-ahead: high[i] KHÔNG ảnh hưởng kết quả', () => {
    const a = mk(110, 101);
    const b = mk(110, 100000);
    expect(breakoutDistAt(a.closes, a.highs, 55)).toBeCloseTo(
      breakoutDistAt(b.closes, b.highs, 55),
      10,
    );
  });
  it('chưa đủ period bar → NaN', () => {
    const highs = Array.from({ length: 56 }, () => 100);
    expect(breakoutDistAt(highs, highs, 54)).toBeNaN();
  });
});

// ─── ma200ReclaimAt (S-5) ────────────────────────────────────────────────────
describe('ma200ReclaimAt', () => {
  it('close trên SMA200 → dương', () => {
    const closes = Array.from({ length: 201 }, () => 100);
    closes[200] = 120; // SMA200 = mean(closes[1..200]) hơi trên 100
    const v = ma200ReclaimAt(closes, 200);
    expect(v).toBeGreaterThan(0);
  });
  it('chưa đủ 200 bar → NaN', () => {
    expect(
      ma200ReclaimAt(
        Array.from({ length: 50 }, () => 100),
        49,
      ),
    ).toBeNaN();
  });
  it('no-look-ahead: chỉ dùng bar ≤ i', () => {
    const base = Array.from({ length: 220 }, () => 100);
    const withFuture = [...base];
    withFuture[210] = 9999; // bar tương lai so với i=200
    expect(ma200ReclaimAt(base, 200)).toBeCloseTo(ma200ReclaimAt(withFuture, 200), 10);
  });
});

// ─── mcVsAthAt (S-5) ─────────────────────────────────────────────────────────
describe('mcVsAthAt', () => {
  it('giá = 50% ATH → 0.5', () => expect(mcVsAthAt(50, 100)).toBeCloseTo(0.5));
  it('giá tại ATH → 0', () => expect(mcVsAthAt(100, 100)).toBeCloseTo(0));
  it('giá vượt ATH cũ → kẹp 0 (không âm)', () => expect(mcVsAthAt(150, 100)).toBe(0));
  it('ath ≤ 0 → NaN', () => expect(mcVsAthAt(50, 0)).toBeNaN());
  it('giá NaN → NaN', () => expect(mcVsAthAt(NaN, 100)).toBeNaN());
});

// ─── atrPctAt (S-5 — bổ sung test còn thiếu) ─────────────────────────────────
describe('atrPctAt', () => {
  it('range cố định → ATR% đúng', () => {
    // mỗi ngày high-low = 10, close = 100 → TR = 10, ATR = 10, ATR% = 10/100 = 0.1
    const highs = Array.from({ length: 20 }, () => 105);
    const lows = Array.from({ length: 20 }, () => 95);
    const closes = Array.from({ length: 20 }, () => 100);
    expect(atrPctAt(highs, lows, closes, 15, 14)).toBeCloseTo(0.1, 5);
  });
  it('chưa đủ period → NaN', () => {
    const s = Array.from({ length: 20 }, () => 100);
    expect(atrPctAt(s, s, s, 10, 14)).toBeNaN();
  });
  it('close=0 → NaN', () => {
    const highs = Array.from({ length: 20 }, () => 5);
    const lows = Array.from({ length: 20 }, () => 0);
    const closes = Array.from({ length: 20 }, () => 0);
    expect(atrPctAt(highs, lows, closes, 15, 14)).toBeNaN();
  });
});

// ─── bbSqueezeAt ─────────────────────────────────────────────────────────────
describe('bbSqueezeAt', () => {
  it('trả về 0.5 khi không đủ lịch sử', () => {
    const closes = Array.from({ length: 30 }, () => 100);
    expect(bbSqueezeAt(closes, 29)).toBe(0.5);
  });
  it('kết quả trong [0, 1]', () => {
    const closes = Array.from({ length: 210 }, (_, i) => 100 + Math.sin(i / 10) * 5);
    const v = bbSqueezeAt(closes, 209);
    expect(v).toBeGreaterThanOrEqual(0);
    expect(v).toBeLessThanOrEqual(1);
  });
});

// ─── oiAccelAt ───────────────────────────────────────────────────────────────
describe('oiAccelAt', () => {
  it('OI tăng 40% qua 7 ngày', () => {
    const oi = [100, 105, 110, 115, 120, 130, 135, 140];
    expect(oiAccelAt(oi, 7, 7)).toBeCloseTo(0.4);
  });
  it('không đủ data → NaN', () => {
    expect(oiAccelAt([100], 0, 7)).toBeNaN();
  });
});

// ─── sectorRsAt ──────────────────────────────────────────────────────────────
describe('sectorRsAt', () => {
  it('coin dẫn đầu sector → dương', () => {
    // coin RS = 0.15, sector mean = 0.05 → sector RS = +0.10
    expect(sectorRsAt(0.15, [0.05, 0.03, 0.07])).toBeCloseTo(0.1);
  });

  it('coin tụt hậu sector → âm', () => {
    expect(sectorRsAt(-0.02, [0.1, 0.12, 0.08])).toBeCloseTo(-0.12);
  });

  it('không có peer → trả 0 (neutral)', () => {
    expect(sectorRsAt(0.1, [])).toBe(0);
  });

  it('tất cả peer NaN → trả 0', () => {
    expect(sectorRsAt(0.1, [NaN, NaN])).toBe(0);
  });

  it('coinRsVsBtc là NaN → trả NaN', () => {
    expect(sectorRsAt(NaN, [0.05])).toBeNaN();
  });
});

// ─── computeSectorMeans ──────────────────────────────────────────────────────
describe('computeSectorMeans', () => {
  const rsMap = new Map([
    ['SOL', 0.1],
    ['ADA', 0.06],
    ['OP', 0.2],
    ['ARB', 0.16],
    ['UNI', 0.08],
  ]);
  const sectorMap = new Map([
    ['SOL', 'L1'],
    ['ADA', 'L1'],
    ['OP', 'L2'],
    ['ARB', 'L2'],
    ['UNI', 'DeFi'],
  ]);

  it('computes mean RS per sector', () => {
    const means = computeSectorMeans(rsMap, sectorMap);
    expect(means.get('L1')).toBeCloseTo(0.08); // (0.10+0.06)/2
    expect(means.get('L2')).toBeCloseTo(0.18); // (0.20+0.16)/2
    expect(means.get('DeFi')).toBeCloseTo(0.08); // only UNI
  });

  it('skips NaN RS values', () => {
    const rs = new Map([
      ['SOL', NaN],
      ['ADA', 0.06],
    ]);
    const sec = new Map([
      ['SOL', 'L1'],
      ['ADA', 'L1'],
    ]);
    const means = computeSectorMeans(rs, sec);
    expect(means.get('L1')).toBeCloseTo(0.06);
  });

  it('coins without sector entry fall into "Other"', () => {
    const rs = new Map([['UNKNOWN', 0.05]]);
    const sec = new Map<string, string>(); // no entry for UNKNOWN
    const means = computeSectorMeans(rs, sec);
    expect(means.get('Other')).toBeCloseTo(0.05);
  });

  it('returns empty map when input is empty', () => {
    expect(computeSectorMeans(new Map(), new Map()).size).toBe(0);
  });
});
