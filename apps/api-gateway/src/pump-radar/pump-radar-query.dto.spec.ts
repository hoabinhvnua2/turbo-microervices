import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import {
  CompareVersionsQueryDto,
  DataGapsQueryDto,
  HealthQueryDto,
  LimitQueryDto,
  MonitorQueryDto,
  OutliersQueryDto,
  SignalsQueryDto,
} from './pump-radar-query.dto';

const validate = <T extends object>(cls: new () => T, payload: unknown) => {
  const dto = plainToInstance(cls, payload as object, { enableImplicitConversion: false });
  const errors = validateSync(dto, { whitelist: true, forbidNonWhitelisted: true });
  return { dto, errors, props: errors.map((e) => e.property) };
};

describe('LimitQueryDto (G-2)', () => {
  it('defaults limit to 50 when absent', () => {
    const { dto, errors } = validate(LimitQueryDto, {});
    expect(errors).toHaveLength(0);
    expect(dto.limit).toBe(50);
  });

  it('coerces a numeric string', () => {
    const { dto, errors } = validate(LimitQueryDto, { limit: '25' });
    expect(errors).toHaveLength(0);
    expect(dto.limit).toBe(25);
  });

  it('rejects a negative / below-min limit (clamp boundary)', () => {
    expect(validate(LimitQueryDto, { limit: '-5' }).props).toContain('limit');
    expect(validate(LimitQueryDto, { limit: '0' }).props).toContain('limit');
  });

  it('rejects a limit above the max (100)', () => {
    expect(validate(LimitQueryDto, { limit: '101' }).props).toContain('limit');
  });

  it('rejects a non-integer limit', () => {
    expect(validate(LimitQueryDto, { limit: '1.5' }).props).toContain('limit');
  });
});

describe('SignalsQueryDto (G-2)', () => {
  it('accepts a valid status', () => {
    expect(validate(SignalsQueryDto, { status: 'open' }).errors).toHaveLength(0);
    expect(validate(SignalsQueryDto, { status: 'played_out' }).errors).toHaveLength(0);
  });

  it('defaults limit to 20 and leaves status undefined', () => {
    const { dto, errors } = validate(SignalsQueryDto, {});
    expect(errors).toHaveLength(0);
    expect(dto.limit).toBe(20);
    expect(dto.status).toBeUndefined();
  });

  it('rejects an unknown status value', () => {
    expect(validate(SignalsQueryDto, { status: 'bogus' }).props).toContain('status');
  });

  it('rejects an out-of-range limit', () => {
    expect(validate(SignalsQueryDto, { limit: '-1' }).props).toContain('limit');
  });
});

describe('MonitorQueryDto / HealthQueryDto (G-2)', () => {
  it('monitor defaults + clamps driftDays', () => {
    expect(validate(MonitorQueryDto, {}).dto.driftDays).toBe(14);
    expect(validate(MonitorQueryDto, { driftDays: '0' }).props).toContain('driftDays');
    expect(validate(MonitorQueryDto, { driftDays: '9999' }).props).toContain('driftDays');
  });

  it('health defaults days/expected', () => {
    const { dto, errors } = validate(HealthQueryDto, {});
    expect(errors).toHaveLength(0);
    expect(dto.days).toBe(7);
    expect(dto.expected).toBe(60);
  });

  it('health rejects negative days', () => {
    expect(validate(HealthQueryDto, { days: '-3' }).props).toContain('days');
  });
});

describe('CompareVersionsQueryDto (G-2)', () => {
  it('accepts two versions', () => {
    expect(
      validate(CompareVersionsQueryDto, { versionA: 'v1', versionB: 'v2' }).errors,
    ).toHaveLength(0);
  });

  it('rejects missing versions', () => {
    const props = validate(CompareVersionsQueryDto, {}).props;
    expect(props).toContain('versionA');
    expect(props).toContain('versionB');
  });
});

describe('DataGapsQueryDto (G-2)', () => {
  it('accepts valid ISO-8601 dates', () => {
    expect(
      validate(DataGapsQueryDto, { from: '2024-01-01', to: '2024-01-07T00:00:00.000Z' }).errors,
    ).toHaveLength(0);
  });

  it('rejects missing / non-ISO dates', () => {
    expect(validate(DataGapsQueryDto, {}).props).toEqual(expect.arrayContaining(['from', 'to']));
    expect(validate(DataGapsQueryDto, { from: 'not-a-date', to: 'nope' }).props).toEqual(
      expect.arrayContaining(['from', 'to']),
    );
  });
});

describe('OutliersQueryDto (G-2)', () => {
  it('accepts a feature with default window', () => {
    const { dto, errors } = validate(OutliersQueryDto, { feature: 'rsVsBtc' });
    expect(errors).toHaveLength(0);
    expect(dto.window).toBe(30);
  });

  it('rejects a missing feature', () => {
    expect(validate(OutliersQueryDto, {}).props).toContain('feature');
  });

  it('rejects an out-of-range window', () => {
    expect(validate(OutliersQueryDto, { feature: 'f', window: '0' }).props).toContain('window');
  });
});
