export interface PublisherResult {
  externalId?: string;
  raw?: unknown;
}

export type PublishOptions = {
  imageUrls?: string[];
};

export interface Publisher {
  publish(
    content: string,
    articleUrl?: string,
    imageUrl?: string,
    options?: PublishOptions,
  ): Promise<PublisherResult>;
}
