import { Component, DestroyRef, OnInit, ChangeDetectionStrategy, effect, inject, signal } from '@angular/core';
import { Title } from '@angular/platform-browser';
import { RouterOutlet } from '@angular/router';
import { MatSidenavModule } from '@angular/material/sidenav';
import { BreakpointObserver } from '@angular/cdk/layout';
import { takeUntilDestroyed, toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { HeaderComponent } from '../header/header.component';
import { SidenavComponent } from '../sidenav/sidenav.component';
import { FooterComponent } from '../footer/footer.component';
import { EntityDrawerComponent } from '../../shared/components/entity-drawer/entity-drawer.component';
import { CompanyConfigService } from '../../core/services/company-config.service';
import { EntityDrawerService } from '../../core/services/entity-drawer.service';
import { FeatureFlagsService } from '../../core/services/feature-flags.service';

@Component({
  selector: 'app-main-layout',
  imports: [
    RouterOutlet,
    MatSidenavModule,
    HeaderComponent,
    SidenavComponent,
    FooterComponent,
    EntityDrawerComponent
  ],
  templateUrl: './main-layout.component.html',
  styleUrl: './main-layout.component.css',
  changeDetection: ChangeDetectionStrategy.OnPush
})
export class MainLayoutComponent implements OnInit {
  private readonly companyConfig = inject(CompanyConfigService);
  private readonly featureFlags = inject(FeatureFlagsService);
  private readonly titleService = inject(Title);
  private readonly destroyRef = inject(DestroyRef);
  private readonly breakpointObserver = inject(BreakpointObserver);
  readonly entityDrawer = inject(EntityDrawerService);

  readonly isSidenavOpen = signal(false);
  readonly isMobile = toSignal(
    this.breakpointObserver.observe('(max-width: 959px)').pipe(map(result => result.matches)),
    { initialValue: false }
  );

  constructor() {
    effect(() => {
      const companyName = this.companyConfig.settings()?.companyName?.trim();
      if (companyName) {
        this.titleService.setTitle(companyName);
      }
    });
  }

  ngOnInit(): void {
    this.companyConfig
      .loadActiveConfig()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe({
        error: () => {
          // Silently ignore config load failures; default shell branding remains active.
        }
      });

    this.featureFlags
      .loadFlags()
      .pipe(takeUntilDestroyed(this.destroyRef))
      .subscribe();
  }

  onNavToggle(open: boolean): void {
    this.isSidenavOpen.set(open);
    if (open) {
      this.entityDrawer.close();
    }
  }

  onNavClick(): void {
    if (this.isMobile()) {
      this.isSidenavOpen.set(false);
    }
  }

  onEntityDrawerOpenedChange(open: boolean): void {
    if (!open) {
      this.entityDrawer.close();
    }
  }
}
