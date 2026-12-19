import type { AudioChoice } from './instagram/instagram-audio';

export interface PublisherResult {
  externalId?: string;
  raw?: unknown;
}

export type PublishOptions = {
  imageUrls?: string[];
  videoUrls?: string[];
  reelUrl?: string;
  reelAudio?: AudioChoice;
};

export interface Publisher {
  publish(
    content: string,
    articleUrl?: string,
    imageUrl?: string,
    options?: PublishOptions,
  ): Promise<PublisherResult>;
}
