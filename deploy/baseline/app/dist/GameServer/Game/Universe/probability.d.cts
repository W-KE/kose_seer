export const PROFILES: Readonly<{
    rare: Readonly<{
        base: 0.01;
        soft: 10;
        increment: 0.03;
        hard: 35;
    }>;
    rarePlus: Readonly<{
        base: 0.003;
        soft: 20;
        increment: 0.02;
        hard: 50;
    }>;
    shiny: Readonly<{
        base: 0.001;
        soft: 30;
        increment: 0.015;
        hard: 65;
    }>;
}>;
export function probability(kind: any, failures: any): number;
export function shouldAppear(kind: any, failures: any, value: any): boolean;
//# sourceMappingURL=probability.d.cts.map