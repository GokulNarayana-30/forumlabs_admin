import { Injectable, inject } from '@angular/core';
import { Observable, map } from 'rxjs';
import { ApiClient } from '../../../core/api/api-client.service';
import { preparePicture } from './prepare-picture';

@Injectable({ providedIn: 'root' })
export class MarketingPicturesService {
  private readonly api = inject(ApiClient);

  /** Here so that a test can stand in for the browser's drawing, which jsdom lacks. */
  readonly prepare = preparePicture;

  /** The public address of the stored picture. Sending the same picture again gives the same address. */
  upload(picture: Blob): Observable<string> {
    const form = new FormData();
    form.append('file', picture, picture.type === 'image/png' ? 'picture.png' : 'picture.jpg');
    return this.api
      .post<{ url: string }>('/staff/marketing/pictures', form)
      .pipe(map(({ url }) => url));
  }
}
