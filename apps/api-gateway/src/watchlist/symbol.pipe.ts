import { BadRequestException, Injectable, PipeTransform } from '@nestjs/common';

/**
 * Validate + chuẩn hóa coin symbol lấy từ path param.
 * Chặn input rác/injection: chỉ cho chữ-số, tối đa 15 ký tự; trả về UPPERCASE.
 */
@Injectable()
export class SymbolPipe implements PipeTransform<string, string> {
  private static readonly PATTERN = /^[A-Za-z0-9]{1,15}$/;

  transform(value: string): string {
    if (typeof value !== 'string' || !SymbolPipe.PATTERN.test(value)) {
      throw new BadRequestException('symbol không hợp lệ (chỉ chữ/số, tối đa 15 ký tự)');
    }
    return value.toUpperCase();
  }
}
