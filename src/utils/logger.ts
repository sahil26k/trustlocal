import chalk from 'chalk';

export const logger = {
  /** Blue arrow — step in progress */
  step: (msg: string): void => {
    console.log(`  ${chalk.blue('→')}  ${msg}`);
  },

  /** Green check — step completed successfully */
  success: (msg: string): void => {
    console.log(`  ${chalk.green('✓')}  ${chalk.green(msg)}`);
  },

  /** Yellow warning — non-fatal */
  warn: (msg: string): void => {
    console.log(`  ${chalk.yellow('⚠')}  ${chalk.yellow(msg)}`);
  },

  /** Red cross — fatal error */
  error: (msg: string): void => {
    console.log(`  ${chalk.red('✗')}  ${chalk.red(msg)}`);
  },

  /** Plain info line (indented) */
  info: (msg: string): void => {
    console.log(`  ${msg}`);
  },

  /** Blank line */
  blank: (): void => {
    console.log('');
  },

  /** Bold section title with surrounding blank lines */
  title: (msg: string): void => {
    console.log(`\n  ${chalk.bold(msg)}\n`);
  },
};
