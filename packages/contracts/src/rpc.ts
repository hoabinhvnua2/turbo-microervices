/** Shape of errors thrown via RpcException so the gateway can map them to HTTP. */
export interface RpcErrorPayload {
  statusCode: number;
  message: string;
}

export const isRpcErrorPayload = (value: unknown): value is RpcErrorPayload =>
  typeof value === 'object' &&
  value !== null &&
  typeof (value as RpcErrorPayload).statusCode === 'number' &&
  typeof (value as RpcErrorPayload).message === 'string';
