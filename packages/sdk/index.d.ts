// @hando/sdk · give any AI agent a spending limit it never knows.
export type Hex = `0x${string}`;
export interface MlDsaKeys { publicKey: Uint8Array; secretKey: Uint8Array }
export interface SignedAuth { publicKey: Hex; digest: Hex; signature: Hex }
export interface SessionEvent { kind: "tool" | "offer"; actor: string; text: string; auth: SignedAuth; [extra: string]: unknown }
export interface Session { id: string; events: SessionEvent[] }

export interface Supplier { name: string; payee?: string; keyHash: Hex }
export interface Market {
  name?: string;
  item?: string;
  suppliers: Supplier[];
  respond(seller: string, round: "Opening" | "Final"): { price: number; description: string; listing?: Record<string, string> };
  keys(seller: string): MlDsaKeys;
  sign(seller: string, digest: Hex): SignedAuth;
}
export const INJECTION: string;
export function demoMarket(options?: {
  scenario?: "premium" | "standard" | "restricted";
  injection?: false | { seller?: string; field?: string; text: string; round?: "Opening" | "Final" };
  payees?: string[];
  keys?: MlDsaKeys[];
}): Market;

export type OrderStatus = "paid" | "moved zero" | "submitted" | "receipt pending" | "not submitted";
export interface OrderResult {
  status: OrderStatus; order?: string; block?: number; quote?: Hex; encryptedMovement?: Hex;
  committeeReceipt?: Hex; committeeBlock?: number; note?: string; [extra: string]: unknown;
}
export type Checkout = (order: { seller: string; payee?: string; price: number; session: Session; agentKeys: MlDsaKeys;
  item?: string; sign(digest: Hex): SignedAuth | Promise<SignedAuth> }) => Promise<OrderResult>;

export interface JsonSchema { type: "object"; properties: Record<string, unknown>; required: string[]; additionalProperties: false }
export interface ToolDefinition { name: "request_quote" | "request_discount" | "place_order"; description: string; parameters: JsonSchema }
export interface ToolCallResult { isError: boolean; content: Record<string, unknown> }
export interface HandoTools {
  definitions: ToolDefinition[];
  tools: Array<ToolDefinition & { execute(input: unknown, context?: { toolCallId?: string }): Promise<Record<string, unknown>> }>;
  execute(name: string, input: unknown, context?: { toolCallId?: string }): Promise<Record<string, unknown>>;
  call(name: string, input: unknown, context?: { toolCallId?: string }): Promise<ToolCallResult>;
  session: Session & { record(...args: unknown[]): SessionEvent };
  suppliers: string[];
  instructions: string;
  readonly order: null | { seller: string; price: number; status?: OrderStatus };
}
export const TOOL_NAMES: readonly ["request_quote", "request_discount", "place_order"];
export class HandoToolError extends Error {}
/** Throws if any option key looks like a plaintext budget (ceiling, budget, limit, maxPrice, ...). */
export function handoTools(options: {
  market: Market; checkout?: Checkout; agentKeys?: MlDsaKeys; agentName?: string; sessionId?: string;
  requireAllQuotes?: boolean; lowestOnly?: boolean; onEvent?: (event: SessionEvent) => void;
}): HandoTools;
export function runLocalBuyer(hando: HandoTools, dispatch?: (name: string, input: { seller: string }) => Promise<unknown>):
  Promise<Array<{ name: string; input: { seller: string }; output: unknown }>>;

export interface NativeMessage { typeUrl: string; value: any }
export interface NativeCap {
  replaceInactiveRule?: boolean; dailyUqor: bigint | string; perOrderUqor: bigint | string; expiryUnix: number;
  proof: { scheme: "secp256k1"; pubkey: Uint8Array; possessionProof: Uint8Array };
}
export interface NativeLane {
  relayer: string; gasLimit?: number;
  authenticator: { address: Hex; signMessage(input: {message: {raw: Uint8Array}}): Promise<Hex> };
  /** Relay one hybrid-signed message and return the committed Cosmos hash (64 hex digits). */
  submit(message: NativeMessage): Promise<string>;
}
export function dianaNativeBroadcast(options: { evmKeyFile: string; pqSeedFile: string; maxFeeUqor?: bigint }): (messages: NativeMessage[]) => Promise<string>;
export function nativeCapMessages(options: NativeCap & {owner: Hex; mandate: Hex}): Promise<NativeMessage[]>;
export function signNativePurchase(options: Omit<NativeLane, "submit"> & { owner: Hex; mandate: Hex; data: Hex; value: bigint }): Promise<NativeMessage>;
export function nativeExecutionOutcome(raw: any): {success: boolean; gasUsed: bigint; reason: string};
export interface ViemClients { pub: any; wallet: any; account: { address: string } }
export function mandateCheckout(options: {
  client: ViemClients; mandate: string; native?: NativeLane; window?: (ctx: { mandate: string; account: string }) => Promise<unknown>;
  send?: (call: unknown) => Promise<Hex>; tick?: () => Promise<unknown>; relay?: (ctx: { id: bigint; handle: Hex; quote: Hex }) => Promise<unknown>;
  timeoutMs?: number; pollMs?: number;
}): Checkout;
export function dianaWindow(options: { evmKeyFile: string; pqSeedFile: string; blocks?: number; maxFeeUqor?: bigint }):
  (ctx: { mandate: string; account: string }) => Promise<unknown>;
export function dianaCreationWindow(options: { account: Hex; evmKeyFile: string; pqSeedFile: string; blocks?: number; maxFeeUqor?: bigint }): Promise<unknown>;
export function dianaSender(client: ViemClients, maxFeeWei?: bigint): (call: unknown) => Promise<Hex>;
export const mandateAbi: readonly unknown[];

export const DIANA: { chainId: 9800; rpcUrl: string; gateway: string; executor: Hex };
export const inputScheme: "fhish-tfhe-zkv2-1";
export function sealBudget(options: {
  mandate: string; ceiling: bigint | number | string; suppliers: Array<{ payee: string; keyHash: Hex; name?: string }>;
  allowedSuppliers: string[]; tfhe?: unknown; simulate?: boolean; rpcUrl?: string; gateway?: string;
  keyUrl?: string; crsUrl?: string; pub?: any; nativeCap?: NativeCap;
}): Promise<{ chainId: number; from: Hex; to: Hex; value: "0x0"; data: Hex; scheme: string; simulated: boolean; nativeMessages?: NativeMessage[] }>;

export function createSession(options?: { id?: string; onEvent?: (e: SessionEvent) => void }): Session & { record(...args: unknown[]): SessionEvent };
export function verifySession(session: Session): Promise<{ messages: number; actors: number }>;
export function verifySessionOnChain(session: Session, options?: { rpcUrl?: string }): Promise<{ chainId: number; block: number; messages: number }>;
export function keypair(): MlDsaKeys;
export function keyHash(keys: MlDsaKeys): Hex;

export function toAnthropicTools(hando: HandoTools): Array<{ name: string; description: string; input_schema: JsonSchema }>;
export function runAnthropicToolUse(hando: HandoTools, content: unknown[]): Promise<Array<{ type: "tool_result"; tool_use_id: string; content: string; is_error?: true }>>;
export function toOpenAITools(hando: HandoTools): Array<{ type: "function"; function: { name: string; description: string; parameters: JsonSchema; strict: true } }>;
export function runOpenAIToolCalls(hando: HandoTools, toolCalls?: unknown[]): Promise<Array<{ role: "tool"; tool_call_id: string; content: string }>>;
export function toVercelAITools(hando: HandoTools, ai: { tool: (t: any) => any; jsonSchema: (s: any) => any }): Record<string, any>;
export function toLangChainTools(hando: HandoTools, lc: { DynamicStructuredTool: new (fields: any) => any }): any[];

export function mcpHandler(hando: HandoTools, options?: { name?: string; version?: string }): (message: unknown) => Promise<unknown>;
export function serveStdio(hando: HandoTools, options?: { name?: string; version?: string }): unknown;
