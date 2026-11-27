import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateModelConfigDto } from './create-model-config.dto';
import { ClampOutlierDto } from './clamp-outlier.dto';

/** Helper: run class-validator the same way the global ValidationPipe does. */
function errorsFor<T extends object>(cls: new () => T, payload: unknown) {
  const dto = plainToInstance(cls, payload, { enableImplicitConversion: true });
  return validateSync(dto as object, {
    whitelist: true,
    forbidNonWhitelisted: true,
  });
}

describe('CreateModelConfigDto (M-1)', () => {
  it('accepts a minimal valid body (version only)', () => {
    expect(errorsFor(CreateModelConfigDto, { version: 'v2' })).toHaveLength(0);
  });

  it('accepts nested weights/thresholds/cooldownDays in range', () => {
    const errs = errorsFor(CreateModelConfigDto, {
      version: 'v3',
      weights: { technical: 0.4, derivatives: 0.1 },
      thresholds: { fire: 80, minRegimeFactor: 0.5, minQuoteVol: 2_000_000, confluenceGroups: 2 },
      cooldownDays: 7,
    });
    expect(errs).toHaveLength(0);
  });

  it('rejects empty version', () => {
    expect(errorsFor(CreateModelConfigDto, { version: '' }).length).toBeGreaterThan(0);
  });

  it('rejects version with illegal characters (@Matches)', () => {
    expect(errorsFor(CreateModelConfigDto, { version: 'v2 drop table' }).length).toBeGreaterThan(0);
  });

  it('rejects weight out of [0,1]', () => {
    const errs = errorsFor(CreateModelConfigDto, {
      version: 'v2',
      weights: { technical: 5 },
    });
    expect(errs.length).toBeGreaterThan(0);
  });

  it('rejects negative cooldownDays', () => {
    expect(
      errorsFor(CreateModelConfigDto, { version: 'v2', cooldownDays: -1 }).length,
    ).toBeGreaterThan(0);
  });

  it('rejects over-posted unknown top-level field (forbidNonWhitelisted)', () => {
    const errs = errorsFor(CreateModelConfigDto, { version: 'v2', active: true });
    expect(errs.length).toBeGreaterThan(0);
  });
});

describe('ClampOutlierDto (M-1)', () => {
  it('accepts valid body without windowDays', () => {
    expect(errorsFor(ClampOutlierDto, { featureId: 'abc', featureName: 'rsVsBtc' })).toHaveLength(
      0,
    );
  });

  it('accepts windowDays within [1,365]', () => {
    expect(
      errorsFor(ClampOutlierDto, { featureId: 'abc', featureName: 'rsVsBtc', windowDays: 30 }),
    ).toHaveLength(0);
  });

  it('rejects empty featureId / featureName', () => {
    expect(errorsFor(ClampOutlierDto, { featureId: '', featureName: '' }).length).toBeGreaterThan(
      0,
    );
  });

  it('rejects windowDays below 1', () => {
    expect(
      errorsFor(ClampOutlierDto, { featureId: 'a', featureName: 'f', windowDays: 0 }).length,
    ).toBeGreaterThan(0);
  });

  it('rejects windowDays above 365', () => {
    expect(
      errorsFor(ClampOutlierDto, { featureId: 'a', featureName: 'f', windowDays: 999999 }).length,
    ).toBeGreaterThan(0);
  });

  it('rejects over-posted unknown field', () => {
    expect(
      errorsFor(ClampOutlierDto, { featureId: 'a', featureName: 'f', evil: 1 }).length,
    ).toBeGreaterThan(0);
  });
});
