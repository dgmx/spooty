import { Injectable, Logger } from '@nestjs/common';
import { TrackEntity } from '../track/track.entity';
import { EnvironmentEnum } from '../environmentEnum';
import { TrackService } from '../track/track.service';
import { ConfigService } from '@nestjs/config';
import * as fs from 'fs';
import * as ffmpeg from 'fluent-ffmpeg';
import { spawn } from 'child_process';
import { Readable } from 'stream';

const META_DATA_TITLE = '-metadata';
const YT_DLP_BASE_ARGS = [
  '--js-runtimes',
  'node',
  '--no-playlist',
  '--no-warnings',
  '--no-progress',
];
const YT_DLP_DOWNLOAD_ARGS = [
  ...YT_DLP_BASE_ARGS,
  '--quiet',
  '-f',
  '140/bestaudio/best',
  '-o',
  '-',
];

enum StreamStates {
  Finish = 'finish',
  Error = 'error',
}

async function runYtDlp(args: string[]): Promise<string> {
  return new Promise((resolve, reject) => {
    const ytDlp = spawn('yt-dlp', args);
    let stdout = '';
    let stderr = '';
    ytDlp.stdout.on('data', (chunk) => (stdout += chunk.toString()));
    ytDlp.stderr.on('data', (chunk) => (stderr += chunk.toString()));
    ytDlp.on('error', reject);
    ytDlp.on('close', (code) => {
      if (code) {
        reject(new Error(`yt-dlp exited with code ${code}: ${stderr.trim()}`));
        return;
      }
      resolve(stdout.trim());
    });
  });
}

@Injectable()
export class YoutubeService {
  private readonly logger = new Logger(TrackService.name);

  constructor(private readonly configService: ConfigService) {}

  async findOnYoutubeOne(artist: string, name: string): Promise<string> {
    this.logger.debug(`Searching ${artist} - ${name} on YT`);
    const query = `${artist} - ${name}`;
    const output = await runYtDlp([
      ...YT_DLP_BASE_ARGS,
      '--flat-playlist',
      '--print',
      '%(webpage_url)s',
      '--',
      `ytsearch1:${query}`,
    ]);
    const url = output.split(/\r?\n/)[0]?.trim();
    if (!url || !url.startsWith('http')) {
      throw new Error(`No YouTube result for: ${query}`);
    }
    this.logger.debug(`Found ${artist} - ${name} on ${url}`);
    return url;
  }

  downloadAndFormat(track: TrackEntity, folderName: string): Promise<void> {
    this.logger.debug(
      `Downloading ${track.artist} - ${track.name} (${track.youtubeUrl}) from YT`,
    );
    return new Promise((res, reject) => {
      const ytDlp = spawn('yt-dlp', [
        ...YT_DLP_DOWNLOAD_ARGS,
        track.youtubeUrl,
      ]);
      let stderr = '';
      ytDlp.stderr.on('data', (chunk) => (stderr += chunk.toString()));
      ytDlp.on(StreamStates.Error, (err) => reject(err));
      ytDlp.on('close', (code) => {
        if (code) {
          reject(
            new Error(`yt-dlp exited with code ${code}: ${stderr.trim()}`),
          );
        }
      });
      ffmpeg(ytDlp.stdout)
        .outputOptions(...this.getFfmpegOptions(track.name, track.artist))
        .format(this.configService.get<string>(EnvironmentEnum.FORMAT))
        .on(StreamStates.Error, (err) => reject(err))
        .pipe(
          fs
            .createWriteStream(folderName)
            .on(StreamStates.Finish, () => {
              this.logger.debug(
                `Downloaded ${track.artist} - ${track.name} to ${folderName}`,
              );
              res();
            })
            .on(StreamStates.Error, (err) => reject(err)),
        );
    });
  }

  private getFfmpegOptions(name: string, artist: string): string[] {
    return [META_DATA_TITLE, `title=${name}`, META_DATA_TITLE, `artist=${artist}`];
  }
}
