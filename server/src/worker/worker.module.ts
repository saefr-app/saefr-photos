import { Module } from '@nestjs/common';

import {
  createMaintenanceRuntime,
  MAINTENANCE_RUNTIME,
} from './maintenance-composition.js';
import type { MaintenanceRuntime } from './maintenance-runtime.js';
import {
  createMetadataRuntime,
  METADATA_RUNTIME,
} from './metadata-composition.js';
import {
  createTrashExpiryRuntime,
  TRASH_EXPIRY_RUNTIME,
} from './trash-expiry-composition.js';
import { WorkerRuntime } from './worker-runtime.js';

// Deliberately imports neither AppModule nor DatabaseModule/AssetsModule.
// Metadata wiring is opt-in through its own factory and remains absent unless
// SAEFR_METADATA_ENABLED is explicitly true.
@Module({
  providers: [
    {
      provide: WorkerRuntime,
      inject: [MAINTENANCE_RUNTIME],
      useFactory: (maintenance: MaintenanceRuntime | null) =>
        new WorkerRuntime(undefined, undefined, () => {
          void maintenance?.tick();
        }),
    },
    {
      provide: MAINTENANCE_RUNTIME,
      useFactory: () => createMaintenanceRuntime(process.env),
    },
    {
      provide: METADATA_RUNTIME,
      useFactory: () => createMetadataRuntime(process.env),
    },
    {
      provide: TRASH_EXPIRY_RUNTIME,
      useFactory: () => createTrashExpiryRuntime(process.env),
    },
  ],
  exports: [
    WorkerRuntime,
    MAINTENANCE_RUNTIME,
    METADATA_RUNTIME,
    TRASH_EXPIRY_RUNTIME,
  ],
})
export class WorkerModule {}
