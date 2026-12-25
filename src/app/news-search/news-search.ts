import { ChangeDetectionStrategy, Component, inject, signal } from '@angular/core';
import { FormControl, ReactiveFormsModule } from '@angular/forms';
import { MatButton } from '@angular/material/button';
import { MatCard } from '@angular/material/card';
import { MatIcon } from '@angular/material/icon';
import { MatError, MatFormField, MatInput, MatLabel } from '@angular/material/input';
import { MatProgressBar } from '@angular/material/progress-bar';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { CertCard } from '../checks/cert-card';
import { TrancoCard } from '../checks/tranco-card';
import { WaybackCard } from '../checks/wayback-card';
import {
  FactCheckResults,
  FactCheckSubmission,
} from '../fact-check/fact-check-results/fact-check-results';
import { BaseCheckService } from '../services/base-check.service';
import { CertCheckService } from '../services/cert-check.service';
import {
  DomainAge,
  DomainRegistration,
  formatUtcDate,
  pluralCategory,
} from '../services/domain-check';
import { TrancoCheckService } from '../services/tranco-check.service';
import { WaybackCheckService } from '../services/wayback-check.service';
import { TipButton } from '../tip-button';
import { newsLinkValidator, requiredNewsLink } from './news-link-validator';

@Component({
  selector: 'app-news-search',
  imports: [
    MatInput,
    MatFormField,
    MatLabel,
    MatError,
    ReactiveFormsModule,
    MatIcon,
    MatButton,
    TranslatePipe,
    MatCard,
    MatProgressBar,
    TipButton,
    CertCard,
    WaybackCard,
    TrancoCard,
    FactCheckResults,
  ],
  templateUrl: './news-search.html',
  changeDetection: ChangeDetectionStrategy.Eager,
  styleUrl: './news-search.scss',
})
export class NewsSearch {
  private readonly translate = inject(TranslateService);

  readonly baseCheck = inject(BaseCheckService);
  readonly certCheck = inject(CertCheckService);
  readonly waybackCheck = inject(WaybackCheckService);
  readonly trancoCheck = inject(TrancoCheckService);
  readonly formatUtcDate = formatUtcDate;

  readonly newsFormControl = new FormControl('', {
    validators: [requiredNewsLink, newsLinkValidator],
    nonNullable: true,
  });

  readonly submission = signal<FactCheckSubmission | null>(null);

  private searchId = 0;

  onSubmit(event: Event): void {
    event.preventDefault();
    const trimmed = this.newsFormControl.value.trim();
    if (trimmed !== this.newsFormControl.value) {
      this.newsFormControl.setValue(trimmed);
    }
    if (this.newsFormControl.invalid) {
      this.newsFormControl.markAsTouched();
      return;
    }
    this.baseCheck.check(trimmed);
    this.certCheck.check(trimmed);
    this.waybackCheck.check(trimmed);
    this.trancoCheck.check(trimmed);
    this.searchId += 1;
    this.submission.set({ link: trimmed, id: this.searchId });
  }

  /** The report stays up while any check is still running or has a result. */
  showResults(): boolean {
    return (
      this.baseCheck.state().status !== 'idle' ||
      this.certCheck.state().status !== 'idle' ||
      this.waybackCheck.state().status !== 'idle' ||
      this.trancoCheck.state().status !== 'idle'
    );
  }

  /** A domain registered less than a year ago. Uses the age already on the record. */
  isYoungDomain(age: DomainAge | null): boolean {
    return age !== null && age.years === 0;
  }

  /** The registry did not publish an organization for the registrant. */
  isOwnerHidden(result: DomainRegistration): boolean {
    return result.registrantOrganization === null;
  }

  ageLabel(age: DomainAge): string {
    const lang = this.translate.getCurrentLang() === 'pl' ? 'pl' : 'en';
    const years = this.translate.instant(`CHECK.YEAR_${pluralCategory(age.years, lang)}`);
    const days = this.translate.instant(`CHECK.DAY_${pluralCategory(age.days, lang)}`);
    return `${age.years} ${years}, ${age.days} ${days}`;
  }

  /** A few sentences a reader can follow before the field grid. */
  summary(result: DomainRegistration): string {
    const sentences = [
      result.age
        ? this.translate.instant('CHECK.SUMMARY.AGE', {
            domain: result.domain,
            age: this.summaryAge(result.age),
          })
        : this.translate.instant('CHECK.SUMMARY.NO_AGE', { domain: result.domain }),
    ];
    if (result.registrantOrganization) {
      const country = result.registrantCountry ? this.countryName(result.registrantCountry) : null;
      sentences.push(
        country
          ? this.translate.instant('CHECK.SUMMARY.ORG_COUNTRY', {
              organization: result.registrantOrganization,
              country,
            })
          : this.translate.instant('CHECK.SUMMARY.ORG', {
              organization: result.registrantOrganization,
            }),
      );
    } else {
      sentences.push(this.translate.instant('CHECK.SUMMARY.NO_ORG'));
    }
    if (result.registrar) {
      sentences.push(
        this.translate.instant('CHECK.SUMMARY.REGISTRAR', { registrar: result.registrar }),
      );
    }
    return sentences.map((sentence) => finishSentence(sentence)).join(' ');
  }

  /** "Poland (PL)" when the value is a region code. Other text is left as published. */
  countryLabel(value: string): string {
    const name = this.countryName(value);
    return name && name !== value ? `${name} (${value})` : value;
  }

  /** Plain meaning for a known registry status. Unknown codes stay unexplained. */
  statusMeaning(status: string): string | null {
    const key = `CHECK.STATUS_TEXT.${plainStatusKey(status)}`;
    const text = this.translate.instant(key);
    return text && text !== key ? text : null;
  }

  private summaryAge(age: DomainAge): string {
    const lang = this.translate.getCurrentLang() === 'pl' ? 'pl' : 'en';
    const parts: string[] = [];
    if (age.years > 0) {
      parts.push(
        `${age.years} ${this.translate.instant(`CHECK.YEAR_${pluralCategory(age.years, lang)}`)}`,
      );
    }
    if (age.days > 0 || parts.length === 0) {
      parts.push(
        `${age.days} ${this.translate.instant(`CHECK.DAY_${pluralCategory(age.days, lang)}`)}`,
      );
    }
    if (parts.length === 2) {
      return this.translate.instant('CHECK.SUMMARY.AGE_JOIN', { years: parts[0], days: parts[1] });
    }
    return parts[0];
  }

  private countryName(value: string): string | null {
    if (!/^[A-Za-z]{2}$/.test(value)) {
      return value;
    }
    const lang = this.translate.getCurrentLang() === 'pl' ? 'pl' : 'en';
    try {
      const name = new Intl.DisplayNames([lang], { type: 'region' }).of(value.toUpperCase());
      return name && name.toUpperCase() !== value.toUpperCase() ? name : null;
    } catch {
      return null;
    }
  }
}

/** Keep a period that is already part of a name, such as "Inc." or "Sp. z o.o." */
export function finishSentence(sentence: string): string {
  const trimmed = sentence.trim();
  return /[.!?]$/.test(trimmed) ? trimmed : `${trimmed}.`;
}

/** RDAP status codes arrive camelCase or as words. Both map to the same glossary key. */
export function plainStatusKey(status: string): string {
  return status
    .replace(/([a-z\d])([A-Z])/g, '$1 $2')
    .replace(/[_-]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .toLowerCase();
}
