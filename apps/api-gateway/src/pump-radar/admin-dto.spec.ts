import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validateSync } from 'class-validator';
import { CreateModelConfigDto } from './create-model-config.dto';
import { ClampOutlierDto } from './clamp-outlier.dto';

const errorsFor = <T extends object>(cls: new () => T, payload: unknown) =>
  validateSync(plainToInstance(cls, payload as object), {
    whitelist: true,
    forbidNonWhitelisted: true,
  });

const flatten = (errs: ReturnType<typeof validateSync>): string[] =>
  errs.flatMap((e) => [e.property, ...(e.children ?? []).map((c) => c.property)]);

describe('CreateModelConfigDto (P0-6)', () => {
  it('accepts a minimal valid payload (version only)', () => {
    expect(errorsFor(CreateModelConfigDto, { version: 'v2' })).toHaveLength(0);
  });

  it('accepts valid nested weights/thresholds + cooldownDays', () => {
    const errs = errorsFor(CreateModelConfigDto, {
      version: 'v2.1_a',
      weights: { technical: 0.3, onchain: 0.2 },
      thresholds: { fire: 80, minRegimeFactor: 0.6, confluenceGroups: 3 },
      cooldownDays: 7,
    });
    expect(errs).toHaveLength(0);
  });

  it('rejects empty / malformed version', () => {
    expect(errorsFor(CreateModelConfigDto, {}).map((e) => e.property)).toContain('version');
    expect(
      errorsFor(CreateModelConfigDto, { version: 'bad version!' }).map((e) => e.property),
    ).toContain('version');
  });

  it('rejects out-of-range weight (> 1) via nested validation', () => {
    const errs = errorsFor(CreateModelConfigDto, { version: 'v2', weights: { technical: 5 } });
    expect(flatten(errs)).toContain('technical');
  });

  it('rejects negative cooldownDays', () => {
    expect(
      errorsFor(CreateModelConfigDto, { version: 'v2', cooldownDays: -1 }).map((e) => e.property),
    ).toContain('cooldownDays');
  });

  it('rejects over-posting unknown fields (forbidNonWhitelisted)', () => {
    const errs = errorsFor(CreateModelConfigDto, { version: 'v2', isAdmin: true });
    expect(errs.map((e) => e.property)).toContain('isAdmin');
  });
});

describe('ClampOutlierDto (P0-6)', () => {
  it('accepts valid payload', () => {
    expect(errorsFor(ClampOutlierDto, { featureId: 'f1', featureName: 'funding' })).toHaveLength(0);
    expect(
      errorsFor(ClampOutlierDto, { featureId: 'f1', featureName: 'funding', windowDays: 30 }),
    ).toHaveLength(0);
  });

  it('rejects missing required ids', () => {
    const props = errorsFor(ClampOutlierDto, {}).map((e) => e.property);
    expect(props).toContain('featureId');
    expect(props).toContain('featureName');
  });

  it('rejects windowDays out of range', () => {
    expect(
      errorsFor(ClampOutlierDto, { featureId: 'f', featureName: 'n', windowDays: 0 }).map(
        (e) => e.property,
      ),
    ).toContain('windowDays');
    expect(
      errorsFor(ClampOutlierDto, { featureId: 'f', featureName: 'n', windowDays: 999 }).map(
        (e) => e.property,
      ),
    ).toContain('windowDays');
  });

  it('rejects over-posting unknown fields', () => {
    expect(
      errorsFor(ClampOutlierDto, { featureId: 'f', featureName: 'n', drop: 'table' }).map(
        (e) => e.property,
      ),
    ).toContain('drop');
  });
});
