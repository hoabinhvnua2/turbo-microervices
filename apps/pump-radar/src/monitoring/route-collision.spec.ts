import { PATH_METADATA, METHOD_METADATA } from '@nestjs/common/constants';
import { RequestMethod } from '@nestjs/common';
import { ScoringController } from '../scoring/scoring.controller';
import { MonitoringController } from './monitoring.controller';

/**
 * REGRESSION P0-4: ScoringController và MonitoringController đều là @Controller()
 * (root prefix). Trước đây cả hai cùng khai báo GET 'metrics/monitor' → Nest map
 * route trùng, chỉ một handler thắng tùy thứ tự load. Test này chốt: không có
 * cặp (method + path) nào bị khai báo ở cả hai controller.
 */
function routesOf(ControllerClass: new (...args: any[]) => unknown): string[] {
  const prefix = Reflect.getMetadata(PATH_METADATA, ControllerClass) ?? '';
  const proto = ControllerClass.prototype;
  return Object.getOwnPropertyNames(proto)
    .filter((name) => name !== 'constructor' && typeof proto[name] === 'function')
    .map((name) => {
      const path = Reflect.getMetadata(PATH_METADATA, proto[name]);
      if (path === undefined) return null;
      const method = Reflect.getMetadata(METHOD_METADATA, proto[name]) as RequestMethod;
      return `${RequestMethod[method]} ${prefix}/${path}`.replace(/\/+/g, '/');
    })
    .filter((r): r is string => r !== null);
}

describe('route collision (P0-4)', () => {
  it('ScoringController no longer declares GET metrics/monitor', () => {
    expect(routesOf(ScoringController)).not.toContain('GET /metrics/monitor');
  });

  it('MonitoringController owns GET metrics/monitor', () => {
    expect(routesOf(MonitoringController)).toContain('GET /metrics/monitor');
  });

  it('no route is declared by both controllers', () => {
    const scoring = new Set(routesOf(ScoringController));
    const overlap = routesOf(MonitoringController).filter((r) => scoring.has(r));
    expect(overlap).toEqual([]);
  });
});
