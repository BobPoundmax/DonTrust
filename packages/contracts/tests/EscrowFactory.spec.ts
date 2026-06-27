import { Blockchain, SandboxContract, TreasuryContract } from '@ton/sandbox';
import { toNano } from '@ton/core';
import { EscrowFactory } from '../build/EscrowFactory/EscrowFactory_EscrowFactory';
import '@ton/test-utils';

describe('EscrowFactory', () => {
  let blockchain: Blockchain;
  let deployer: SandboxContract<TreasuryContract>;
  let escrowFactory: SandboxContract<EscrowFactory>;

  beforeEach(async () => {
    blockchain = await Blockchain.create();
    const treasury = await blockchain.treasury('treasury');
    const oracle = await blockchain.treasury('oracle');
    const jetton = await blockchain.treasury('jetton');

    escrowFactory = blockchain.openContract(
      await EscrowFactory.fromInit(treasury.address, oracle.address, jetton.address, 604800n),
    );

    deployer = await blockchain.treasury('deployer');

    const deployResult = await escrowFactory.send(
      deployer.getSender(),
      { value: toNano('0.1') },
      null,
    );

    expect(deployResult.transactions).toHaveTransaction({
      from: deployer.address,
      to: escrowFactory.address,
      deploy: true,
      success: true,
    });
  });

  it('should deploy', async () => {
    expect(escrowFactory.address).toBeDefined();
  });
});
