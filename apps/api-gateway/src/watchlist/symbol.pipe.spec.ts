import { BadRequestException } from '@nestjs/common';
import { SymbolPipe } from './symbol.pipe';

describe('SymbolPipe', () => {
  const pipe = new SymbolPipe();

  it('chuẩn hóa về UPPERCASE', () => {
    expect(pipe.transform('near')).toBe('NEAR');
    expect(pipe.transform('Btc')).toBe('BTC');
  });

  it('cho phép chữ + số', () => {
    expect(pipe.transform('1INCH')).toBe('1INCH');
  });

  it('từ chối ký tự đặc biệt / injection', () => {
    expect(() => pipe.transform('../etc')).toThrow(BadRequestException);
    expect(() => pipe.transform('BTC;DROP')).toThrow(BadRequestException);
    expect(() => pipe.transform('a b')).toThrow(BadRequestException);
  });

  it('từ chối chuỗi rỗng và quá dài (>15)', () => {
    expect(() => pipe.transform('')).toThrow(BadRequestException);
    expect(() => pipe.transform('A'.repeat(16))).toThrow(BadRequestException);
  });

  it('chấp nhận đúng 15 ký tự (biên)', () => {
    expect(pipe.transform('A'.repeat(15))).toBe('A'.repeat(15));
  });
});
