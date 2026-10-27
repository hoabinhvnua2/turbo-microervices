import { Test, TestingModule } from '@nestjs/testing';
import { ScoringController } from './scoring.controller';
import { ScoringService } from './scoring.service';
import { NotFoundException } from '@nestjs/common';
import type { ScoreDto, SignalDto } from '@repo/contracts';

const scoringMock = {
  getLatestScores: jest.fn(),
  getScoreForSymbol: jest.fn(),
  getSignals: jest.fn(),
  getRollingPrecision: jest.fn(),
};

const mockScore: ScoreDto = {
  symbol: 'NEAR',
  date: '2024-04-01',
  pumpScore: 85,
  rank: 1,
  confidence: 'high',
  technicalScore: 70,
  derivativesScore: 65,
  onchainScore: 60,
  narrativeScore: 55,
  fundamentalScore: 50,
  regimeFactor: 1.0,
  modelVersion: 'v1',
  reasons: [],
};

const mockSignal: SignalDto = {
  id: 'sig-1',
  symbol: 'NEAR',
  firedAt: '2024-04-01T10:00:00.000Z',
  pumpScore: 85,
  severity: 'high',
  reason: 'PumpScore 85.0 — leading: rsVsBtc',
  status: 'open',
};

describe('ScoringController', () => {
  let controller: ScoringController;

  beforeEach(async () => {
    jest.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      controllers: [ScoringController],
      providers: [{ provide: ScoringService, useValue: scoringMock }],
    }).compile();
    controller = module.get(ScoringController);
  });

  it('GET /scores — calls getLatestScores with limit', async () => {
    scoringMock.getLatestScores.mockResolvedValue([mockScore]);
    const result = await controller.getScores(50);
    expect(scoringMock.getLatestScores).toHaveBeenCalledWith(50);
    expect(result).toEqual([mockScore]);
  });

  it('GET /scores/:symbol — returns score when found', async () => {
    scoringMock.getScoreForSymbol.mockResolvedValue(mockScore);
    const result = await controller.getScore('near');
    expect(scoringMock.getScoreForSymbol).toHaveBeenCalledWith('NEAR');
    expect(result).toEqual(mockScore);
  });

  it('GET /scores/:symbol — throws 404 when not found', async () => {
    scoringMock.getScoreForSymbol.mockResolvedValue(null);
    await expect(controller.getScore('UNKNOWN')).rejects.toThrow(NotFoundException);
  });

  it('GET /signals — calls getSignals with limit and optional status', async () => {
    scoringMock.getSignals.mockResolvedValue([mockSignal]);
    const result = await controller.getSignals(20, 'open');
    expect(scoringMock.getSignals).toHaveBeenCalledWith(20, 'open');
    expect(result).toEqual([mockSignal]);
  });

  it('GET /signals — calls getSignals without status filter when not provided', async () => {
    scoringMock.getSignals.mockResolvedValue([mockSignal]);
    await controller.getSignals(20, undefined);
    expect(scoringMock.getSignals).toHaveBeenCalledWith(20, undefined);
  });

  it('GET /metrics/precision — returns precision object', async () => {
    const precision = { total: 10, hits: 7, precision10: 0.7 };
    scoringMock.getRollingPrecision.mockResolvedValue(precision);
    const result = await controller.getPrecision();
    expect(result).toEqual(precision);
  });
});
